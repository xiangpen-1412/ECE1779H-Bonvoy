import { z } from "zod";

import { AppError } from "../common/errors/app-error.js";

export const imageConfig = {
    maxFileSize: 5 * 1024 * 1024,
    signedUrlTtlSeconds: 5 * 60,
};

const spacesEnvSchema = z.object({
    SPACES_ENDPOINT: z.url().refine((value) => {
        const url = new URL(value);

        return url.protocol === "https:" &&
            url.hostname.endsWith(".digitaloceanspaces.com") &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash &&
            url.pathname === "/";
    }),
    SPACES_REGION: z.string().trim().min(1).default("us-east-1"),
    SPACES_BUCKET: z.string().trim().min(3).max(63)
        .regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/),
    SPACES_ACCESS_KEY_ID: z.string().trim().min(1),
    SPACES_SECRET_ACCESS_KEY: z.string().trim().min(1),
});

export function getSpacesConfig() {
    const result = spacesEnvSchema.safeParse(process.env);

    if (!result.success) {
        throw new AppError({
            statusCode: 503,
            code: "STORAGE_NOT_CONFIGURED",
            message: "Image storage is not configured.",
        });
    }

    return {
        endpoint: result.data.SPACES_ENDPOINT,
        region: result.data.SPACES_REGION,
        bucket: result.data.SPACES_BUCKET,
        accessKeyId: result.data.SPACES_ACCESS_KEY_ID,
        secretAccessKey: result.data.SPACES_SECRET_ACCESS_KEY,
    };
}
