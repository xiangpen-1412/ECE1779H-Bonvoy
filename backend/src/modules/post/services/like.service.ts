import { prisma } from "../../../lib/prisma.js";
import {
    mapPostWriteError,
    postNotFound,
    requireExistingPost,
} from "./post.service.js";

export async function getMyLike(postId: string, userId: string) {
    const post = await prisma.post.findUnique({
        where: { id: postId, suspendedAt: null },
        select: {
            likes: {
                where: { userId },
                select: { userId: true },
            },
        },
    });

    if (!post) {
        throw postNotFound();
    }

    return { postId, liked: post.likes.length > 0 };
}

export async function addLike(postId: string, userId: string) {
    await requireExistingPost(postId);

    try {
        await prisma.postLike.createMany({
            data: [{ userId, postId }],
            skipDuplicates: true,
        });
    } catch (error) {
        throw mapPostWriteError(error);
    }

    return { postId, liked: true };
}

export async function removeLike(postId: string, userId: string) {
    await requireExistingPost(postId);
    await prisma.postLike.deleteMany({ where: { userId, postId } });

    return { postId, liked: false };
}
