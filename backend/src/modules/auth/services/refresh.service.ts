import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";

import { issueAccessToken } from "../security/access-token.js";

import {
    generateOpaqueToken,
    hashOpaqueToken,
} from "../security/opaque-token.js";

export async function refreshSession(refreshToken: string) {
    const refreshTokenHash = hashOpaqueToken(refreshToken);

    const session = await prisma.authSession.findUnique({
        where: {
            refreshTokenHash: refreshTokenHash,
        },
        select: {
            id: true,
            userId: true,
            rememberMe: true,
            expiresAt: true,
            revokedAt: true,
            user: {
                select: {
                    status: true,
                    emailVerified: true,
                },
            },
        },
    });

    if (!session) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_REFRESH_TOKEN_INVALID",
            message: "Refresh token is invalid.",
        });
    }

    if (session.revokedAt !== null) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_REFRESH_TOKEN_REVOKED",
            message: "Session has been revoked.",
        });
    }

    if (session.expiresAt.getTime() <= Date.now()) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_SESSION_EXPIRED",
            message: "Session has expired. Please sign in again.",
        });
    }

    if (session.user.status === "DISABLED") {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_ACCOUNT_DISABLED",
            message: "Account is disabled.",
        });
    }

    if (!session.user.emailVerified) {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_EMAIL_VERIFICATION_REQUIRED",
            message: "Email verification is required.",
        });
    }

    if (session.user.status !== "ACTIVE") {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_ACCOUNT_NOT_ACTIVE",
            message: "Account is not active.",
        });
    }

    const nextRefreshToken = generateOpaqueToken();
    const nextRefreshTokenHash = hashOpaqueToken(nextRefreshToken);

    const accessTokenResult = await issueAccessToken({
        userId: session.userId,
        sessionId: session.id,
    });

    const refreshedAt = new Date();

    const updated = await prisma.authSession.updateMany({
        where: {
            id: session.id,
            refreshTokenHash: refreshTokenHash,
            revokedAt: null,
            expiresAt: {
                gt: refreshedAt,
            },
            user: {
                is: {
                    status: "ACTIVE",
                    emailVerified: true,
                }
            }
        },
        data: {
            refreshTokenHash: nextRefreshTokenHash,
            lastUsedAt: refreshedAt,
        }
    })

    if (updated.count !== 1) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_REFRESH_TOKEN_INVALID",
            message: "Refresh token is no longer valid. Please sign in again.",
        });
    }

    return {
        userId: session.userId,
        data: {
            accessToken: accessTokenResult.accessToken,
            tokenType: accessTokenResult.tokenType,
            accessTokenExpiresIn: accessTokenResult.expiresIn,
            accessTokenExpiresAt: accessTokenResult.expiresAt,
        },
        refreshToken: nextRefreshToken,
        refreshTokenExpiresAt: session.expiresAt,
        rememberMe: session.rememberMe,
    };

}