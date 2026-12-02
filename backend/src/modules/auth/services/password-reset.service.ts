import { setTimeout } from "node:timers/promises";

import { AppError } from "../../../common/errors/app-error.js";
import { httpConfig } from "../../../config/http.js";
import { sendEmail, type EmailMessage } from "../../../lib/mailer.js";
import { prisma } from "../../../lib/prisma.js";
import type { ResetPasswordInput } from "../schemas/auth.schema.js";
import { generateOpaqueToken, hashOpaqueToken } from "../security/opaque-token.js";
import { hashPassword } from "../security/password.js";

const linkTtlMs = 20 * 60_000;
const emailCooldownMs = 60_000;
const emailWindowMs = 60 * 60_000;
const emailWindowLimit = 3;
const minimumResponseMs = 200;

export function passwordResetOrigin(tls: boolean): string | null {
    const origin = URL.parse(httpConfig.frontendOrigin);
    return tls &&
        process.env.BONVOY_BACKEND_TLS_ENABLED === "true" &&
        process.env.BONVOY_PASSWORD_RESET_ENABLED === "true" &&
        origin?.protocol === "https:" &&
        origin.origin === httpConfig.frontendOrigin
        ? origin.origin
        : null;
}

export function requirePasswordResetOrigin(tls: boolean): string {
    const origin = passwordResetOrigin(tls);
    if (!origin) {
        throw new AppError({
            statusCode: 503,
            code: "PASSWORD_RESET_UNAVAILABLE",
            message: "Password reset is temporarily unavailable. Please try again later.",
        });
    }

    return origin;
}

export async function preparePasswordResetEmail(
    email: string,
    origin: string,
): Promise<EmailMessage | null> {
    const started = performance.now();
    const result = await prisma.$transaction(async (tx) => {
        const [user] = await tx.$queryRaw<Array<{ id: string; email: string }>>`
            SELECT id, email FROM auth_users
            WHERE email_normalized = ${email.toLowerCase()}
              AND status = 'ACTIVE'
              AND email_verified = true
            FOR UPDATE
        `;
        if (!user) return null;

        const now = new Date();
        const recent = await tx.passwordResetToken.findMany({
            where: {
                userId: user.id,
                createdAt: { gt: new Date(now.getTime() - emailWindowMs) },
            },
            select: { createdAt: true },
            orderBy: { createdAt: "desc" },
            take: emailWindowLimit,
        });
        const [latest] = recent;
        if (
            recent.length >= emailWindowLimit ||
            (latest && latest.createdAt.getTime() > now.getTime() - emailCooldownMs)
        ) return null;

        const token = generateOpaqueToken();
        const expiresAt = new Date(now.getTime() + linkTtlMs);
        await tx.passwordResetToken.create({
            data: {
                userId: user.id,
                tokenHash: hashOpaqueToken(token),
                createdAt: now,
                expiresAt,
            },
        });
        return { email: user.email, token, expiresAt };
    });

    // Keep normal responses independent of account eligibility and provider latency.
    await setTimeout(Math.max(0, minimumResponseMs - (performance.now() - started)));
    if (!result) return null;

    const resetUrl = new URL("/reset-password", origin);
    resetUrl.hash = new URLSearchParams({ token: result.token }).toString();
    return {
        to: result.email,
        subject: "Reset your Bonvoy password",
        text: [
            "Open this link to set a new password for your Bonvoy account:",
            "",
            resetUrl.toString(),
            "",
            `This link expires at ${result.expiresAt.toUTCString()}.`,
            "If you did not request a password reset, you can ignore this email.",
        ].join("\n"),
    };
}

export async function deliverPasswordResetEmail(email: EmailMessage): Promise<void> {
    try {
        await sendEmail(email);
    } catch {
        // The mailer records the provider error without recipient or message data.
    }
}

function invalidResetToken(): AppError {
    return new AppError({
        statusCode: 400,
        code: "AUTH_PASSWORD_RESET_INVALID",
        message: "This password reset link is invalid, expired, or already used. Request a new link.",
    });
}

export async function resetPassword({ token, password }: ResetPasswordInput): Promise<void> {
    const tokenHash = hashOpaqueToken(token);
    const record = await prisma.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, expiresAt: true, consumedAt: true },
    });
    if (!record || record.consumedAt || record.expiresAt.getTime() <= Date.now()) {
        throw invalidResetToken();
    }

    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async (tx) => {
        // Use the same account lock as issuance and password-based login.
        const [user] = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM auth_users
            WHERE id = ${record.userId}::uuid
              AND status = 'ACTIVE'
              AND email_verified = true
            FOR UPDATE
        `;
        if (!user) throw invalidResetToken();

        const now = new Date();
        const claimed = await tx.$executeRaw`
            UPDATE password_reset_tokens
            SET consumed_at = GREATEST(${now}, created_at + INTERVAL '1 millisecond')
            WHERE id = ${record.id}::uuid
              AND consumed_at IS NULL
              AND expires_at > ${now}
        `;
        if (claimed !== 1) throw invalidResetToken();

        await tx.authUser.update({
            where: { id: user.id },
            data: {
                passwordHash,
                passwordChangedAt: now,
                failedLoginCount: 0,
                lockedUntil: null,
            },
        });

        await tx.$executeRaw`
            UPDATE password_reset_tokens
            SET consumed_at = GREATEST(${now}, created_at + INTERVAL '1 millisecond')
            WHERE user_id = ${user.id}::uuid AND consumed_at IS NULL
        `;
        await tx.$executeRaw`
            UPDATE auth_sessions
            SET revoked_at = GREATEST(${now}, issued_at + INTERVAL '1 millisecond')
            WHERE user_id = ${user.id}::uuid AND revoked_at IS NULL
        `;
    });
}
