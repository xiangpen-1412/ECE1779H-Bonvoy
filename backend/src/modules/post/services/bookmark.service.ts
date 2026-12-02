import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { mapPostWriteError, requireExistingPost } from "./post.service.js";

import type { PostPageInput } from "../schemas/post.schemas.js";

export async function addBookmark(postId: string, userId: string) {
    await requireExistingPost(postId);

    try {
        await prisma.bookmark.createMany({
            data: [{ userId, postId }],
            skipDuplicates: true,
        });
    } catch (error) {
        throw mapPostWriteError(error);
    }

    return { postId, bookmarked: true };
}

export async function removeBookmark(postId: string, userId: string) {
    await requireExistingPost(postId);
    await prisma.bookmark.deleteMany({ where: { userId, postId } });

    return { postId, bookmarked: false };
}

export async function getBookmarks(userId: string, input: PostPageInput) {
    const [items, total] = await prisma.$transaction([
        prisma.bookmark.findMany({
            where: { userId, post: { suspendedAt: null } },
            select: {
                createdAt: true,
                post: {
                    select: {
                        id: true,
                        title: true,
                        tags: true,
                        createdAt: true,
                        destination: {
                            select: {
                                id: true,
                                name: true,
                                slug: true,
                                country: true,
                                subtitle: true,
                                attribution: true,
                            },
                        },
                    },
                },
            },
            orderBy: [{ createdAt: "desc" }, { postId: "desc" }],
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.bookmark.count({ where: { userId, post: { suspendedAt: null } } }),
    ], {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    return { items, page: input.page, pageSize: input.pageSize, total };
}
