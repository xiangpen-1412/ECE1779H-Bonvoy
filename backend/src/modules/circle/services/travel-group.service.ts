import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { circlePerson, circlePersonSelect, requireAcceptedFriend } from "./friendship.service.js";

const groupSelect = {
    id: true,
    name: true,
    description: true,
    owner: { select: circlePersonSelect },
    members: {
        select: { user: { select: circlePersonSelect } },
        where: { user: { status: "ACTIVE" } },
        orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
    },
} satisfies Prisma.TravelGroupSelect;

function groupModel(group: Prisma.TravelGroupGetPayload<{ select: typeof groupSelect }>) {
    return {
        ...group,
        owner: circlePerson(group.owner),
        members: group.members.map(({ user }) => circlePerson(user)),
    };
}

function groupNotFound() {
    return new AppError({
        statusCode: 404,
        code: "TRAVEL_GROUP_NOT_FOUND",
        message: "Group not found.",
    });
}

export async function listTravelGroups(viewerId: string) {
    const groups = await prisma.travelGroup.findMany({
        where: { OR: [{ ownerId: viewerId }, { members: { some: { userId: viewerId } } }] },
        select: groupSelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    return groups.map(groupModel);
}

export async function createTravelGroup(ownerId: string, input: { name: string; description?: string }) {
    const group = await prisma.travelGroup.create({
        data: { ownerId, name: input.name, description: input.description || null },
        select: groupSelect,
    });
    return groupModel(group);
}

export async function addGroupMember(ownerId: string, groupId: string, userId: string) {
    const group = await prisma.travelGroup.findUnique({ where: { id: groupId, ownerId }, select: { id: true } });
    if (!group) throw groupNotFound();

    await requireAcceptedFriend(ownerId, userId);
    try {
        await prisma.travelGroupMember.createMany({
            data: { groupId, userId },
            skipDuplicates: true,
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            throw new AppError({
                statusCode: 404,
                code: "GROUP_MEMBER_UNAVAILABLE",
                message: "The group or traveler is no longer available.",
            });
        }
        throw error;
    }
    return { groupId, userId };
}

export async function removeGroupMember(viewerId: string, groupId: string, userId: string) {
    const permission = viewerId === userId
        ? { OR: [{ ownerId: viewerId }, { members: { some: { userId: viewerId } } }] }
        : { ownerId: viewerId };
    const group = await prisma.travelGroup.findUnique({
        where: { ...permission, id: groupId },
        select: { ownerId: true },
    });
    if (!group) throw groupNotFound();
    if (group.ownerId === userId) {
        throw new AppError({
            statusCode: 400,
            code: "GROUP_OWNER_CANNOT_LEAVE",
            message: "Group organizers can delete their group.",
        });
    }

    await prisma.travelGroupMember.deleteMany({ where: { groupId, userId } });
    return { groupId, userId };
}

export async function deleteTravelGroup(ownerId: string, id: string) {
    const result = await prisma.travelGroup.deleteMany({ where: { id, ownerId } });
    if (!result.count) throw groupNotFound();
    return { groupId: id };
}
