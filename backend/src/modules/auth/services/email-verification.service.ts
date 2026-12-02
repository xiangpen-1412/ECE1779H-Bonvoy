import { AppError } from "../../../common/errors/app-error.js";
import { prisma } from "../../../lib/prisma.js";

import {
    generateOpaqueToken,
    hashOpaqueToken,
} from "../security/opaque-token.js";

import { sendVerificationEmail } from "./verification-email.service.js";

function invalidToken(): AppError {
    return new AppError({
        statusCode: 400,
        code: "AUTH_EMAIL_VERIFICATION_INVALID",
        message: "Verification link is invalid, expired, or already used. Request another email if needed.",
    });
}

export async function verifyEmail(token: string) {
    const tokenHash = hashOpaqueToken(token);

    await prisma.$transaction(async (tx) => {
        // Resends and all links for the same account must take the same lock first.
        const [user] = await tx.$queryRaw<Array<{
            id: string;
            status: string;
            emailVerified: boolean;
        }>>`
            SELECT u.id, u.status::text, u.email_verified AS "emailVerified"
            FROM auth_users u
            JOIN email_verification_tokens t ON t.user_id = u.id
            WHERE t.token_hash = ${tokenHash}
            FOR UPDATE OF u
        `;
        if (!user || (user.status !== "ACTIVE" && user.status !== "PENDING_VERIFICATION")) {
            throw invalidToken();
        }

        const record = await tx.emailVerificationToken.findUnique({
            where: {
                tokenHash,
            },
            select: {
                expiresAt: true,
                consumedAt: true,
            },
        });

        const now = new Date();
        if (!record || record.expiresAt <= now) {
            throw invalidToken();
        }
        if (user.emailVerified && user.status === "ACTIVE") {
            return;
        }
        if (record.consumedAt || user.emailVerified) {
            throw invalidToken();
        }

        await tx.authUser.update({
            where: { id: user.id },
            data: {
                emailVerified: true,
                status: "ACTIVE",
            },
        });

        await tx.emailVerificationToken.updateMany({
            where: {
                userId: user.id,
                consumedAt: null,
            },
            data: {
                consumedAt: now,
            },
        });
    });

    return {
        result: "EMAIL_VERIFIED",
    };
}

export async function resendVerificationEmail(email: string) {
    const result = {
        result: "VERIFICATION_EMAIL_REQUESTED",
    };

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.authUser.findUnique({
        where: {
            emailNormalized: normalizedEmail,
        },
        select: {
            id: true,
            email: true,
            status: true,
            emailVerified: true,
        },
    });

    if (
        !user ||
        user.status === "DISABLED" ||
        user.emailVerified
    ) {
        return result;
    }

    const token = generateOpaqueToken();
    const expiresAt = new Date(
        Date.now() + 20 * 60 * 1000,
    );

    const created = await prisma.$transaction(async (tx) => {
        const eligible = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM auth_users
            WHERE id = ${user.id}::uuid
              AND email_verified = false
              AND status <> 'DISABLED'
            FOR UPDATE
        `;

        if (eligible.length === 0) {
            return false;
        }

        const latest = await tx.emailVerificationToken.findFirst({
            where: {
                userId: user.id,
            },
            orderBy: {
                createdAt: "desc",
            },
            select: {
                createdAt: true,
            },
        });

        if (
            latest &&
            latest.createdAt.getTime() > Date.now() - 60_000
        ) {
            return false;
        }

        await tx.emailVerificationToken.create({
            data: {
                userId: user.id,
                tokenHash: hashOpaqueToken(token),
                expiresAt,
            },
        });

        return true;
    });

    if (created) {
        await sendVerificationEmail({
            email: user.email,
            token,
            expiresAt,
        });
    }

    return result;
}
