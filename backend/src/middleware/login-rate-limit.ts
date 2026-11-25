import { rateLimit } from "express-rate-limit";

import { AppError } from "../common/errors/app-error.js";

export const loginRateLimiter = rateLimit({
    windowMs: 3 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,

    handler: (_req, _res, next) => {
        next(new AppError({
            statusCode: 429,
            code: "AUTH_RATE_LIMITED",
            message: "Too many login requests. Please try again later.",
        }));
    },
})