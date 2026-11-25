import { rateLimit } from "express-rate-limit";

import { AppError } from "../common/errors/app-error.js";

export const refreshRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,

    handler: (_req, _res, next) => {
        next(new AppError({
            statusCode: 429,
            code: "AUTH_RATE_LIMITED",
            message: "Too many refresh requests. Please try again later.",
        }));
    },
});