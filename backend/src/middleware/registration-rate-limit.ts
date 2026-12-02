import { rateLimit } from "express-rate-limit";

import { AppError } from "../common/errors/app-error.js";

function createLimiter(
    limit: number,
    message: string,
) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit,
        standardHeaders: "draft-8",
        legacyHeaders: false,

        handler: (_req, _res, next) => {
            next(new AppError({
                statusCode: 429,
                code: "AUTH_RATE_LIMITED",
                message,
            }));
        },
    });
}

export const registrationRateLimiter = createLimiter(
    5,
    "Too many registration requests. Please try again later.",
);

export const verificationResendRateLimiter = createLimiter(
    5,
    "Too many verification email requests. Please try again later.",
);

export const emailVerificationRateLimiter = createLimiter(
    20,
    "Too many email verification attempts. Please try again later.",
);

export const passwordResetRequestRateLimiter = createLimiter(
    20,
    "Too many password reset requests. Please try again later.",
);

export const passwordResetRateLimiter = createLimiter(
    20,
    "Too many password reset attempts. Please try again later.",
);
