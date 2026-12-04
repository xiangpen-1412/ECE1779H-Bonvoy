import type {
    NextFunction,
    Request,
    Response,
} from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";

import { AppError } from "../common/errors/app-error.js";
import { imageConfig } from "../config/spaces.js";

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: imageConfig.maxFileSize,
        files: 1,
        fields: 0,
        parts: 2,
    },
}).single("file");

export const postImageRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,

    handler: (_req, _res, next) => {
        next(new AppError({
            statusCode: 429,
            code: "IMAGE_UPLOAD_RATE_LIMITED",
            message: "Too many image uploads. Please try again later.",
        }));
    },
});

export function uploadPostImage(
    req: Request,
    res: Response,
    next: NextFunction,
): void {
    if (!req.is("multipart/form-data")) {
        next(new AppError({
            statusCode: 415,
            code: "UNSUPPORTED_MEDIA_TYPE",
            message: "Image upload must use multipart/form-data.",
        }));

        return;
    }

    upload(req, res, (error: unknown) => {
        if (error) {
            const tooLarge = error instanceof multer.MulterError &&
                error.code === "LIMIT_FILE_SIZE";

            next(new AppError({
                statusCode: tooLarge ? 413 : 400,
                code: tooLarge ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE_UPLOAD",
                message: tooLarge
                    ? "Image must not exceed 5 MB."
                    : "Upload exactly one file using the file field, with no other fields.",
            }));

            return;
        }

        if (!req.file || req.file.size === 0) {
            next(new AppError({
                statusCode: 400,
                code: "IMAGE_REQUIRED",
                message: "A nonempty image file is required.",
            }));

            return;
        }

        next();
    });
}

const batchUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: imageConfig.maxFileSize, files: 8, fields: 0, parts: 9 },
}).array("files", 8);

export function uploadPostImages(req: Request, res: Response, next: NextFunction): void {
    if (!req.is("multipart/form-data")) {
        next(new AppError({ statusCode: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Image upload must use multipart/form-data." }));
        return;
    }
    batchUpload(req, res, (error: unknown) => {
        if (error) {
            const tooLarge = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
            next(new AppError({ statusCode: tooLarge ? 413 : 400, code: tooLarge ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE_UPLOAD", message: tooLarge ? "Each photo must not exceed 5 MiB." : "Upload 1 to 8 photos using the files field, with no other fields." }));
            return;
        }
        if (!Array.isArray(req.files) || !req.files.length || req.files.some(file => !file.size)) {
            next(new AppError({ statusCode: 400, code: "IMAGE_REQUIRED", message: "Choose at least one nonempty photo." }));
            return;
        }
        next();
    });
}
