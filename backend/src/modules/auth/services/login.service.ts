import { randomUUID } from "node:crypto";

import { AppError } from "../../../common/errors/app-error.js";
import { jwtConfig } from "../../../config/jwt.js";
import { authConfig } from "../../../config/auth.js";
import { prisma } from "../../../lib/prisma.js";

import { issueAccessToken } from "../security/access-token.js";
import type { LoginInput } from "../schemas/auth.schema.js";

import {
    recordLoginFailure,
    verifyLoginPassword,
} from "./login-protection.js";

import {
    generateOpaqueToken,
    hashOpaqueToken,
} from "../security/opaque-token.js";

export async function login(input: LoginInput, purpose: "user" | "admin" = "user") {
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await prisma.authUser.findUnique({
        where: {
            emailNormalized: normalizedEmail,
        },
        select: {
            id: true,
            email: true,
            passwordHash: true,
            status: true,
            roleName: true,
            emailVerified: true,
            lockedUntil: true,
        },
    });

    const passwordMatch = await verifyLoginPassword(
        input.password,
        user?.passwordHash,
    );

    if (!user || !passwordMatch) {
        if (user) {
            await recordLoginFailure(
                user.id,
                user.passwordHash,
            );
        }

        throw new AppError({
            statusCode: 401,
            code: "AUTH_INVALID_CREDENTIALS",
            message: "Email or password is incorrect.",
        });
    }

    if (user.status === "DISABLED") {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_ACCOUNT_DISABLED",
            message: "Account is disabled.",
        });
    }

    if (!user.emailVerified) {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_EMAIL_VERIFICATION_REQUIRED",
            message: "Email verification is required.",
        });
    }

    if (user.status !== "ACTIVE") {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_ACCOUNT_NOT_ACTIVE",
            message: "Account is not active.",
        });
    }

    if (
        user.lockedUntil !== null &&
        user.lockedUntil.getTime() > Date.now()
    ) {
        throw new AppError({
            statusCode: 403,
            code: "AUTH_ACCOUNT_LOCKED",
            message: "Account is temporarily locked. Please try again later.",
        });
    }

    const adminLogin = purpose === "admin";
    if (adminLogin && user.roleName !== "administrator") {
        throw new AppError({
            statusCode: 403, code: "ADMIN_ACCESS_DENIED", message: "Administrator access is required.",
        });
    }

    const sessionId = randomUUID();

    const refreshToken = generateOpaqueToken();
    const refreshTokenHash = hashOpaqueToken(refreshToken);

    let sessionTtlSeconds = input.rememberMe
        ? authConfig.rememberedSessionTtlSeconds
        : authConfig.sessionTtlSeconds;

    if (adminLogin) sessionTtlSeconds = authConfig.adminSessionTtlSeconds;

    const issuedAt = new Date();
    const expiresAt = new Date(
        issuedAt.getTime() + sessionTtlSeconds * 1000,
    );

    const issuedAccessToken = await issueAccessToken({
        userId: user.id,
        sessionId,
    }, adminLogin ? jwtConfig.adminAudience : jwtConfig.audience);

    const safeUser = await prisma.$transaction(async (tx) => {
        const updateResult = await tx.authUser.updateMany({
            where: {
                id: user.id,
                passwordHash: user.passwordHash,
                status: "ACTIVE",
                emailVerified: true,
                ...(adminLogin ? { roleName: "administrator" } : {}),
                OR: [
                    {
                        lockedUntil: null,
                    },
                    {
                        lockedUntil: {
                            lte: issuedAt,
                        },
                    },
                ],
            },
            data: {
                failedLoginCount: 0,
                lockedUntil: null,
                lastLoginAt: issuedAt,
            },
        });

        if (updateResult.count !== 1) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_INVALID_CREDENTIALS",
                message: "Email or password is incorrect.",
            });
        }

        await tx.authSession.create({
            data: {
                id: sessionId,
                userId: user.id,
                refreshTokenHash,
                rememberMe: input.rememberMe,
                issuedAt,
                lastUsedAt: issuedAt,
                expiresAt,
            },
        });

        const account = await tx.authUser.findUniqueOrThrow({
            where: {
                id: user.id,
            },
            select: {
                id: true,
                email: true,
                userProfiles: {
                    select: {
                        firstName: true,
                        lastName: true,
                    },
                },
                status: true,
                emailVerified: true,
            },
        });

        if (!account.userProfiles) {
            throw new AppError({
                statusCode: 500,
                code: "USER_PROFILE_MISSING",
                message: "User profile is missing.",
            });
        }

        return {
            id: account.id,
            email: account.email,
            firstName: account.userProfiles.firstName,
            lastName: account.userProfiles.lastName,
            status: account.status,
            emailVerified: account.emailVerified,
        };
    });

    return {
        data: {
            ...issuedAccessToken,
            user: safeUser,
            session: {
                sessionId,
            },
        },
        refreshToken,
        refreshTokenExpiresAt: expiresAt,
        rememberMe: input.rememberMe,
    };
}
