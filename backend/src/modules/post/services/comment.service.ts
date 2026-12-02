import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { mapPostWriteError, postNotFound, requireExistingPost } from "./post.service.js";

import type { PostPageInput } from "../schemas/post.schemas.js";

const commentSelect = {
    id: true,
    postId: true,
    content: true,
    createdAt: true,
    author: {
        select: {
            id: true,
            userProfiles: {
                select: { firstName: true, lastName: true },
            },
        },
    },
} satisfies Prisma.CommentSelect;

function toCommentResponse(comment: Prisma.CommentGetPayload<{ select: typeof commentSelect }>) {
    return {
        id: comment.id,
        postId: comment.postId,
        content: comment.content,
        createdAt: comment.createdAt,
        author: {
            id: comment.author.id,
            firstName: comment.author.userProfiles?.firstName ?? null,
            lastName: comment.author.userProfiles?.lastName ?? null,
        },
    };
}

export async function getComments(postId: string, input: PostPageInput) {
    const post = await prisma.post.findUnique({
        where: { id: postId, suspendedAt: null },
        select: {
            comments: {
                select: commentSelect,
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                skip: (input.page - 1) * input.pageSize,
                take: input.pageSize,
            },
            _count: { select: { comments: true } },
        },
    });

    if (!post) {
        throw postNotFound();
    }

    return {
        items: post.comments.map(toCommentResponse),
        page: input.page,
        pageSize: input.pageSize,
        total: post._count.comments,
    };
}

export async function createComment(postId: string, authorId: string, content: string) {
    await requireExistingPost(postId);

    try {
        const comment = await prisma.comment.create({
            data: { postId, authorId, content },
            select: commentSelect,
        });

        return toCommentResponse(comment);
    } catch (error) {
        throw mapPostWriteError(error);
    }
}

export async function deleteComment(id: string, authorId: string) {
    const comment = await prisma.comment.findUnique({
        where: { id },
        select: { authorId: true },
    });

    if (!comment) {
        throw commentNotFound();
    }

    if (comment.authorId !== authorId) {
        throw new AppError({
            statusCode: 403,
            code: "COMMENT_ACCESS_DENIED",
            message: "You can only delete your own comments.",
        });
    }

    const result = await prisma.comment.deleteMany({ where: { id, authorId } });

    if (result.count === 0) {
        throw commentNotFound();
    }

    return { result: "COMMENT_DELETED" };
}

function commentNotFound(): AppError {
    return new AppError({
        statusCode: 404,
        code: "COMMENT_NOT_FOUND",
        message: "Comment not found.",
    });
}
