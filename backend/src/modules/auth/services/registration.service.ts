import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";

import type { RegisterInput } from "../schemas/auth.schema.js";
import { hashPassword } from "../security/password.js";

import {
    generateOpaqueToken,
    hashOpaqueToken,
} from "../security/opaque-token.js";

import { sendVerificationEmail } from "./verification-email.service.js";

export async function register(input: RegisterInput) {
    const email = input.email.trim();
    const emailNormalized = email.toLowerCase();

    const existing = await prisma.authUser.findUnique({
        where: {
            emailNormalized,
        },
        select: {
            id: true,
        },
    });

    if (existing) {
        throw duplicateEmail();
    }

    const passwordHash = await hashPassword(input.password);
    const token = generateOpaqueToken();
    const expiresAt = new Date(
        Date.now() + 20 * 60 * 1000,
    );

    let user;

    try {
        user = await prisma.$transaction(async (tx) => {
            const account = await tx.authUser.create({
                data: {
                    email,
                    emailNormalized,
                    passwordHash,
                    status: "PENDING_VERIFICATION",
                    emailVerified: false,
                },
                select: {
                    id: true,
                    email: true,
                    status: true,
                    emailVerified: true,
                },
            });

            await tx.userProfiles.create({
                data: {
                    userId: account.id,
                    firstName: input.firstName,
                    lastName: input.lastName,
                },
            });

            await tx.emailVerificationToken.create({
                data: {
                    userId: account.id,
                    tokenHash: hashOpaqueToken(token),
                    expiresAt,
                },
            });

            return account;
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            throw duplicateEmail();
        }

        throw error;
    }

    await sendVerificationEmail({
        email: user.email,
        token,
        expiresAt,
    });

    return {
        user,
        verificationRequired: true,
    };
}

function duplicateEmail(): AppError {
    return new AppError({
        statusCode: 409,
        code: "AUTH_EMAIL_ALREADY_EXISTS",
        message: "Email is already registered. Sign in or request another verification email.",
    });
}
