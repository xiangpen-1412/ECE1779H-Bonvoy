import { AppError } from "../../../common/errors/app-error.js";
import { jwtConfig } from "../../../config/jwt.js";
import { prisma } from "../../../lib/prisma.js";

import { verifyAccessToken } from "../security/access-token.js";
import type { VerifiedAccessToken } from "../security/access-token.js";

export async function authenticateAccessToken(
    token: string,
    audience?: string,
): Promise<VerifiedAccessToken> {
    const identity = await verifyAccessToken(token, audience);

    const session = await prisma.authSession.findUnique({
        where: {
            id: identity.sessionId,
        },
        select: {
            userId: true,
            expiresAt: true,
            revokedAt: true,
            user: {
                select: {
                    status: true,
                    roleName: true,
                    emailVerified: true,
                },
            },
        },
    });

    if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now()
    ) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_SESSION_EXPIRED",
            message: "Session is no longer valid. Please sign in again.",
        });
    }

    if (session.userId !== identity.userId) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_TOKEN_INVALID",
            message: "Access token is invalid.",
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

    if (audience === jwtConfig.adminAudience && session.user.roleName !== "administrator") {
        throw new AppError({
            statusCode: 403, code: "ADMIN_ACCESS_DENIED", message: "Administrator access is required.",
        });
    }

    return identity;
}
