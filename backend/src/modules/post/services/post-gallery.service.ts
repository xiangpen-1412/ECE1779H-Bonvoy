import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";
import { cleanupImageObject, getImageObjectUrl, uploadImageObject } from "../../../lib/spaces.js";
import { imageConfig } from "../../../config/spaces.js";
import { requirePostImageAuthor } from "./post-image.service.js";
import type { Prisma } from "../../../generated/prisma/client.js";

export type GalleryImage = { id: string; key: string; mimeType: string; size: number; uploadId: string };
export const galleryImages = (value: Prisma.JsonValue): GalleryImage[] => value as GalleryImage[];
export const imageMetadata = ({ id, mimeType, size }: GalleryImage) => ({ id, mimeType, size });
const conflict = () => new AppError({ statusCode: 409, code: "POST_IMAGE_CHANGED", message: "The post or photos changed during upload. Reload and try again." });

// Cover remains in the original columns. Only additional photos live in this bounded array.
export async function appendPostImages(postId: string, authorId: string, uploadId: string, files: Express.Multer.File[], requestId?: string) {
    await requirePostImageAuthor(postId, authorId);
    const post = await prisma.post.findUniqueOrThrow({ where: { id: postId }, select: {
        imageKey: true, imageMimeType: true, imageSize: true, additionalImages: true, imageUploadId: true,
    } });
    const previous = galleryImages(post.additionalImages);
    const response = (cover: { mimeType: string | null; size: number | null } | null, photos: GalleryImage[]) => ({ postId, image: cover, photos: photos.map(imageMetadata) });
    // A lost response must not cause the same batch to be appended a second time.
    if (post.imageUploadId === uploadId || previous.some(image => image.uploadId === uploadId)) {
        return response(post.imageKey ? { mimeType: post.imageMimeType, size: post.imageSize } : null, previous);
    }
    if (!files.length || files.length + previous.length + Number(Boolean(post.imageKey)) > 8) {
        throw new AppError({ statusCode: 400, code: "POST_IMAGE_LIMIT", message: "A story can have at most 8 photos." });
    }
    // Validate the entire batch before the first storage write.
    const images: GalleryImage[] = [];
    for (const file of files) {
        if (!file.size || file.size > imageConfig.maxFileSize) {
            throw new AppError({ statusCode: file.size ? 413 : 400, code: "INVALID_IMAGE_SIZE", message: "Each photo must be nonempty and at most 5 MiB." });
        }
        const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
        if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type.mime)) {
            throw new AppError({ statusCode: 415, code: "IMAGE_TYPE_NOT_SUPPORTED", message: "Only JPEG, PNG and WebP images are supported." });
        }
        const id = randomUUID();
        images.push({ id, key: `posts/${postId}/${id}.${type.mime === "image/jpeg" ? "jpg" : type.ext}`, mimeType: type.mime, size: file.size, uploadId });
    }
    const attempted: GalleryImage[] = [];
    const cover = post.imageKey ? null : images[0]!;
    const additions = cover ? images.slice(1) : images;
    const all = [...previous, ...additions];
    let commitAttempted = false;
    let rejected = false;
    try {
        for (let index = 0; index < images.length; index++) {
            const image = images[index]!;
            attempted.push(image); // Include uploads that might time out after reaching storage.
            await uploadImageObject(image.key, files[index]!.buffer, image.mimeType);
        }
        // A single conditional write serializes append/replace/delete races without holding a DB transaction during upload.
        commitAttempted = true;
        const updated = await prisma.post.updateMany({ where: {
            id: postId, authorId, imageKey: post.imageKey,
            additionalImages: { equals: previous },
        }, data: {
            additionalImages: all,
            ...(cover ? { imageKey: cover.key, imageMimeType: cover.mimeType, imageSize: cover.size, imageUploadId: uploadId } : {}),
        } });
        rejected = updated.count !== 1;
        if (rejected) throw conflict();
    } catch (error) {
        if (commitAttempted && !rejected) {
            // A database timeout can arrive after commit. Reconcile before deleting any uploaded objects.
            try {
                const current = await prisma.post.findUnique({ where: { id: postId }, select: {
                    imageKey: true, imageMimeType: true, imageSize: true, imageUploadId: true, additionalImages: true,
                } });
                if (current && (current.imageUploadId === uploadId || galleryImages(current.additionalImages).some(image => image.uploadId === uploadId))) {
                    return response(current.imageKey ? { mimeType: current.imageMimeType, size: current.imageSize } : null, galleryImages(current.additionalImages));
                }
            } catch {
                // Keep potentially referenced objects; the same upload ID is safe to retry once DB access returns.
                console.error(JSON.stringify({ event: "IMAGE_COMMIT_UNKNOWN", postId, uploadId, objectKeys: attempted.map(image => image.key), requestId }));
                throw error;
            }
        }
        await Promise.all(attempted.map(image => cleanupImageObject(image.key, requestId)));
        throw error;
    }
    return response(cover ? { mimeType: cover.mimeType, size: cover.size } : { mimeType: post.imageMimeType, size: post.imageSize }, all);
}

export async function getAdditionalImageUrl(postId: string, imageId: string, download: boolean) {
    const post = await prisma.post.findUnique({ where: { id: postId, suspendedAt: null }, select: { additionalImages: true } });
    const image = post && galleryImages(post.additionalImages).find(item => item.id === imageId);
    if (!image) throw new AppError({ statusCode: 404, code: "POST_IMAGE_NOT_FOUND", message: "Photo not found." });
    const extension = image.mimeType === "image/jpeg" ? "jpg" : image.mimeType === "image/png" ? "png" : "webp";
    return getImageObjectUrl(image.key, image.mimeType, `post-${postId}-${image.id}.${extension}`, download);
}
