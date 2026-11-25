import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";

type FriendState = "none" | "incoming" | "outgoing" | "accepted";
type FriendshipState = { requesterId: string; acceptedAt: Date | null };

export const circlePersonSelect = {
    id: true,
    userProfiles: { select: { firstName: true, lastName: true } },
} satisfies Prisma.AuthUserSelect;

export function circlePerson(user: Prisma.AuthUserGetPayload<{ select: typeof circlePersonSelect }>) {
    return {
        id: user.id,
        firstName: user.userProfiles?.firstName ?? null,
        lastName: user.userProfiles?.lastName ?? null,
    };
}

function travelerNotFound() {
    return new AppError({
        statusCode: 404,
        code: "TRAVELER_NOT_FOUND",
        message: "Traveler not found.",
    });
}

function pair(viewerId: string, otherId: string) {
    if (viewerId === otherId) {
        throw new AppError({
            statusCode: 400,
            code: "SELF_FRIENDSHIP",
            message: "Choose another traveler.",
        });
    }

    const [firstUserId, secondUserId] = viewerId < otherId
        ? [viewerId, otherId]
        : [otherId, viewerId];
    return { firstUserId, secondUserId };
}

function friendState(viewerId: string, friendship: FriendshipState | null | undefined): FriendState {
    if (!friendship) return "none";
    if (friendship.acceptedAt) return "accepted";
    return friendship.requesterId === viewerId ? "outgoing" : "incoming";
}

function forViewer(viewerId: string): Prisma.FriendshipWhereInput {
    return { OR: [{ firstUserId: viewerId }, { secondUserId: viewerId }] };
}

async function requireTraveler(id: string) {
    const user = await prisma.authUser.findUnique({
        where: { id, status: "ACTIVE" },
        select: { id: true },
    });
    if (!user) throw travelerNotFound();
}

export async function searchTravelers(viewerId: string, query: string, page: number) {
    const pageSize = 12;
    const words = query.split(/\s+/).filter(Boolean);
    const travelers = await prisma.authUser.findMany({
        where: {
            id: { not: viewerId },
            status: "ACTIVE",
            userProfiles: {
                isNot: null,
                is: {
                    AND: words.map((word) => {
                        const contains = [...word].map(character => "%_\\".includes(character) ? "\\" + character : character).join("");
                        return {
                            OR: [
                                { firstName: { contains, mode: "insensitive" } },
                                { lastName: { contains, mode: "insensitive" } },
                            ],
                        };
                    }),
                },
            },
        },
        select: circlePersonSelect,
        orderBy: [{ userProfiles: { firstName: "asc" } }, { userProfiles: { lastName: "asc" } }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize + 1,
    });
    const people = travelers.slice(0, pageSize).map(circlePerson);
    const ids = people.map(person => person.id);
    const friendships = ids.length ? await prisma.friendship.findMany({
        where: {
            OR: [
                { firstUserId: viewerId, secondUserId: { in: ids } },
                { secondUserId: viewerId, firstUserId: { in: ids } },
            ],
        },
        select: { firstUserId: true, secondUserId: true, requesterId: true, acceptedAt: true },
    }) : [];
    const byOtherId = new Map(friendships.map(friendship => [
        friendship.firstUserId === viewerId ? friendship.secondUserId : friendship.firstUserId,
        friendship,
    ]));

    return {
        items: people.map(person => ({ ...person, state: friendState(viewerId, byOtherId.get(person.id)) })),
        nextPage: travelers.length > pageSize ? page + 1 : null,
    };
}

export async function listFriendships(viewerId: string) {
    const friendships = await prisma.friendship.findMany({
        where: {
            ...forViewer(viewerId),
            firstUser: { status: "ACTIVE" },
            secondUser: { status: "ACTIVE" },
        },
        select: {
            firstUser: { select: circlePersonSelect },
            secondUser: { select: circlePersonSelect },
            requesterId: true,
            acceptedAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { firstUserId: "asc" }, { secondUserId: "asc" }],
    });
    const result = {
        accepted: [] as ReturnType<typeof circlePerson>[],
        incoming: [] as ReturnType<typeof circlePerson>[],
        outgoing: [] as ReturnType<typeof circlePerson>[],
    };
    for (const friendship of friendships) {
        const other = friendship.firstUser.id === viewerId ? friendship.secondUser : friendship.firstUser;
        const status = friendship.acceptedAt ? "accepted" : friendship.requesterId === viewerId ? "outgoing" : "incoming";
        result[status].push(circlePerson(other));
    }
    return result;
}

async function readStatus(viewerId: string, otherId: string) {
    const friendship = await prisma.friendship.findUnique({
        where: { firstUserId_secondUserId: pair(viewerId, otherId) },
        select: { acceptedAt: true, requesterId: true },
    });
    return { userId: otherId, state: friendState(viewerId, friendship) };
}

export async function getFriendship(viewerId: string, otherId: string) {
    await requireTraveler(otherId);
    return readStatus(viewerId, otherId);
}

export async function sendFriendRequest(viewerId: string, otherId: string) {
    const ids = pair(viewerId, otherId);
    await requireTraveler(otherId);

    try {
        await prisma.friendship.createMany({
            data: { ...ids, requesterId: viewerId },
            skipDuplicates: true,
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            throw travelerNotFound();
        }
        throw error;
    }
    return readStatus(viewerId, otherId);
}

export async function acceptFriendRequest(viewerId: string, otherId: string) {
    const ids = pair(viewerId, otherId);
    await requireTraveler(otherId);

    const accepted = await prisma.friendship.updateMany({
        where: { ...ids, requesterId: otherId, acceptedAt: null },
        data: { acceptedAt: new Date() },
    });
    if (!accepted.count) {
        const alreadyAccepted = await prisma.friendship.findFirst({
            where: { ...ids, requesterId: otherId, acceptedAt: { not: null } },
            select: { firstUserId: true },
        });
        if (!alreadyAccepted) {
            throw new AppError({
                statusCode: 409,
                code: "FRIEND_REQUEST_UNAVAILABLE",
                message: "This friend request is no longer available to accept.",
            });
        }
    }
    return { userId: otherId, state: "accepted" as const };
}

export async function deleteFriendship(viewerId: string, otherId: string, pending: boolean) {
    const ids = pair(viewerId, otherId);
    await prisma.friendship.deleteMany({
        where: { ...ids, acceptedAt: pending ? null : { not: null } },
    });
    return readStatus(viewerId, otherId);
}

export async function requireAcceptedFriend(viewerId: string, otherId: string) {
    const ids = pair(viewerId, otherId);
    const friendship = await prisma.friendship.findFirst({
        where: {
            ...ids,
            acceptedAt: { not: null },
            firstUser: { status: "ACTIVE" },
            secondUser: { status: "ACTIVE" },
        },
        select: { firstUserId: true },
    });
    if (!friendship) {
        throw new AppError({
            statusCode: 403,
            code: "GROUP_FRIEND_REQUIRED",
            message: "Only accepted friends can be added to your group.",
        });
    }
}
