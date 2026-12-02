import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import type { PostPageInput } from "../../post/schemas/post.schemas.js";

const profileSelect = { firstName: true, lastName: true, bio: true };

function authorNotFound() {
    return new AppError({
        statusCode: 404,
        code: "AUTHOR_NOT_FOUND",
        message: "Author not found.",
    });
}

async function requireAuthor(authorId: string) {
    const user = await prisma.authUser.findUnique({
        where: { id: authorId, status: "ACTIVE" },
        select: { id: true },
    });

    if (!user) throw authorNotFound();
}

export async function getAuthor(viewerId: string, authorId: string) {
    const author = await prisma.authUser.findUnique({
        where: { id: authorId, status: "ACTIVE" },
        select: {
            id: true,
            userProfiles: { select: profileSelect },
            followers: { where: { followerId: viewerId }, select: { followerId: true } },
            _count: {
                select: {
                    posts: { where: { suspendedAt: null } },
                    followers: { where: { follower: { status: "ACTIVE" } } },
                    following: { where: { author: { status: "ACTIVE" } } },
                },
            },
        },
    });
    if (!author) throw authorNotFound();

    return {
        id: author.id,
        firstName: author.userProfiles?.firstName ?? null,
        lastName: author.userProfiles?.lastName ?? null,
        bio: author.userProfiles?.bio ?? null,
        isFollowing: author.followers.length > 0,
        followerCount: author._count.followers,
        followingCount: author._count.following,
        postCount: author._count.posts,
    };
}

export async function setFollowing(followerId: string, authorId: string, following: boolean) {
    if (authorId === followerId) {
        throw new AppError({
            statusCode: 400,
            code: "SELF_FOLLOW",
            message: "You cannot follow yourself.",
        });
    }

    await requireAuthor(authorId);
    const relation = { followerId, authorId };
    if (following) {
        try {
            await prisma.userFollow.createMany({ data: [relation], skipDuplicates: true });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
                throw authorNotFound();
            }
            throw error;
        }
    } else {
        await prisma.userFollow.deleteMany({ where: relation });
    }
    return { authorId, isFollowing: following };
}

export async function listConnections(
    viewerId: string,
    authorId: string,
    list: "followers" | "following",
    input: PostPageInput,
) {
    await requireAuthor(authorId);
    const relation = list === "followers"
        ? { following: { some: { authorId } } }
        : { followers: { some: { followerId: authorId } } };
    const where: Prisma.AuthUserWhereInput = { ...relation, status: "ACTIVE" };
    const [users, total] = await prisma.$transaction([
        prisma.authUser.findMany({
            where,
            select: {
                id: true,
                userProfiles: { select: profileSelect },
                followers: { where: { followerId: viewerId }, select: { followerId: true } },
            },
            orderBy: { id: "asc" },
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.authUser.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const items = users.map((user) => ({
        id: user.id,
        firstName: user.userProfiles?.firstName ?? null,
        lastName: user.userProfiles?.lastName ?? null,
        bio: user.userProfiles?.bio ?? null,
        isFollowing: user.followers.length > 0,
    }));
    return { items, page: input.page, pageSize: input.pageSize, total };
}
