import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";

import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";
import {
    uploadImageObject,
    cleanupImageObject,
    getImageObjectUrl,
} from "../../../lib/spaces.js";

export async function requirePostImageAuthor(
    postId: string,
    authorId: string,
) {
    const post = await prisma.post.findUnique({
        where: {
            id: postId,
        },
        select: {
            authorId: true,
            imageKey: true,
        },
    });

    if (!post) {
        throw new AppError({
            statusCode: 404,
            code: "POST_NOT_FOUND",
            message: "Post not found.",
        });
    }

    if (post.authorId !== authorId) {
        throw new AppError({
            statusCode: 403,
            code: "POST_ACCESS_DENIED",
            message: "You can only modify your own posts.",
        });
    }

    return post;
}

export async function setPostImage(
    postId: string,
    authorId: string,
    file: Express.Multer.File,
    requestId?: string,
) {
    const post = await requirePostImageAuthor(postId, authorId);

    let fileType;

    try {
        fileType = await fileTypeFromBuffer(file.buffer);
    } catch {
        throw invalidImage();
    }

    if (
        !fileType ||
        !["image/jpeg", "image/png", "image/webp"].includes(fileType.mime)
    ) {
        throw invalidImage();
    }

    const extension = fileType.mime === "image/jpeg"
        ? "jpg"
        : fileType.mime === "image/png" ? "png" : "webp";
    const imageKey = `posts/${postId}/${randomUUID()}.${extension}`;

    try {
        await uploadImageObject(imageKey, file.buffer, fileType.mime);
    } catch (error) {
        // A timed-out upload may have reached storage; remove its unique key if possible.
        await cleanupImageObject(imageKey, requestId);

        throw error;
    }

    try {
        const updated = await prisma.post.updateMany({
            where: {
                id: postId,
                authorId,
                imageKey: post.imageKey,
            },
            data: {
                imageKey,
                imageMimeType: fileType.mime,
                imageSize: file.size,
            },
        });

        if (updated.count !== 1) {
            throw new AppError({
                statusCode: 409,
                code: "POST_IMAGE_CHANGED",
                message: "The post or image changed during upload. Reload and try again.",
            });
        }
    } catch (error) {
        await cleanupImageObject(imageKey, requestId);

        throw error;
    }

    if (post.imageKey) {
        await cleanupImageObject(post.imageKey, requestId);
    }

    return {
        postId,
        image: {
            mimeType: fileType.mime,
            size: file.size,
        },
    };
}

export async function getPostImageUrl(
    postId: string,
    download: boolean,
) {
    const post = await prisma.post.findUnique({
        where: {
            id: postId,
            suspendedAt: null,
        },
        select: {
            imageKey: true,
            imageMimeType: true,
        },
    });

    if (!post) {
        throw new AppError({
            statusCode: 404,
            code: "POST_NOT_FOUND",
            message: "Post not found.",
        });
    }

    if (!post.imageKey || !post.imageMimeType) {
        throw new AppError({
            statusCode: 404,
            code: "POST_IMAGE_NOT_FOUND",
            message: "This post does not have an image.",
        });
    }

    const extension = post.imageMimeType === "image/jpeg"
        ? "jpg"
        : post.imageMimeType === "image/png" ? "png" : "webp";

    return getImageObjectUrl(
        post.imageKey,
        post.imageMimeType,
        `post-${postId}.${extension}`,
        download,
    );
}

function invalidImage(): AppError {
    return new AppError({
        statusCode: 415,
        code: "IMAGE_TYPE_NOT_SUPPORTED",
        message: "Only JPEG, PNG and WebP images are supported.",
    });
}
