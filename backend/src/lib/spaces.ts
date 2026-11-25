import {
    S3Client,
    PutObjectCommand,
    DeleteObjectCommand,
    GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { AppError } from "../common/errors/app-error.js";
import { getSpacesConfig, imageConfig } from "../config/spaces.js";

let client: S3Client | undefined;

function getStorage() {
    const config = getSpacesConfig();

    if (!client) {
        client = new S3Client({
            endpoint: config.endpoint,
            region: config.region,
            forcePathStyle: false,
            credentials: {
                accessKeyId: config.accessKeyId,
                secretAccessKey: config.secretAccessKey,
            },
            maxAttempts: 2,
            requestChecksumCalculation: "WHEN_REQUIRED",
            responseChecksumValidation: "WHEN_REQUIRED",
        });
    }

    return {
        client,
        bucket: config.bucket,
    };
}

export async function uploadImageObject(
    key: string,
    body: Buffer,
    contentType: string,
): Promise<void> {
    const storage = getStorage();

    try {
        await storage.client.send(new PutObjectCommand({
            Bucket: storage.bucket,
            Key: key,
            Body: body,
            ContentType: contentType,
            ContentLength: body.length,
            ACL: "private",
            CacheControl: "private, max-age=300",
        }), {
            abortSignal: AbortSignal.timeout(20_000),
        });
    } catch {
        throw new AppError({
            statusCode: 503,
            code: "STORAGE_UNAVAILABLE",
            message: "Image upload is temporarily unavailable. Please try again later.",
        });
    }
}

export async function deleteImageObject(key: string): Promise<void> {
    const storage = getStorage();

    try {
        await storage.client.send(new DeleteObjectCommand({
            Bucket: storage.bucket,
            Key: key,
        }), {
            abortSignal: AbortSignal.timeout(20_000),
        });
    } catch {
        throw new AppError({
            statusCode: 503,
            code: "STORAGE_UNAVAILABLE",
            message: "Image storage is temporarily unavailable.",
        });
    }
}

export async function cleanupImageObject(
    key: string,
    requestId?: string,
): Promise<void> {
    try {
        await deleteImageObject(key);
    } catch {
        // Keep enough information to remove an orphan manually; never log credentials.
        console.error(JSON.stringify({
            event: "IMAGE_CLEANUP_FAILED",
            objectKey: key,
            requestId,
        }));
    }
}

export async function getImageObjectUrl(
    key: string,
    contentType: string,
    filename: string,
    download: boolean,
) {
    const storage = getStorage();
    const signedAt = new Date();

    try {
        const url = await getSignedUrl(
            storage.client,
            new GetObjectCommand({
                Bucket: storage.bucket,
                Key: key,
                ResponseContentType: contentType,
                ResponseContentDisposition: `${download ? "attachment" : "inline"}; filename="${filename}"`,
            }),
            {
                expiresIn: imageConfig.signedUrlTtlSeconds,
                signingDate: signedAt,
            },
        );

        return {
            url,
            expiresAt: new Date(
                signedAt.getTime() + imageConfig.signedUrlTtlSeconds * 1000,
            ).toISOString(),
        };
    } catch {
        throw new AppError({
            statusCode: 503,
            code: "STORAGE_UNAVAILABLE",
            message: "Image links are temporarily unavailable.",
        });
    }
}
