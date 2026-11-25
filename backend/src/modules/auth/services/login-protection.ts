import { authConfig } from "../../../config/auth.js";
import { prisma } from "../../../lib/prisma.js";

import { generateOpaqueToken } from "../security/opaque-token.js";
import {
    hashPassword,
    verifyPassword,
} from "../security/password.js";

let dummyPasswordHashPromise: Promise<string> | undefined;

export async function verifyLoginPassword(
    password: string,
    storedPasswordHash: string | undefined,
): Promise<boolean> {
    let passwordHash = storedPasswordHash;

    if (passwordHash === undefined) {
        if (dummyPasswordHashPromise === undefined) {
            dummyPasswordHashPromise = hashPassword(
                generateOpaqueToken(),
            );
        }

        passwordHash = await dummyPasswordHashPromise;
    }

    const match = await verifyPassword(password, passwordHash);

    return storedPasswordHash !== undefined && match;
}

export async function recordLoginFailure(
    userId: string,
    verifiedPasswordHash: string,
): Promise<void> {
    const attemptedAt = new Date();

    const lockedUntil = new Date(attemptedAt.getTime() + authConfig.loginLockSeconds * 1000);

    await prisma.$transaction(async (tx) => {
        await tx.authUser.updateMany({
            where: {
                id: userId,
                passwordHash: verifiedPasswordHash,
                lockedUntil: {
                    lte: attemptedAt,
                },
            },
            data: {
                failedLoginCount: 0,
                lockedUntil: null,
            }
        });

        const updated = await tx.authUser.updateMany({
            where: {
                id: userId,
                passwordHash: verifiedPasswordHash,
                lockedUntil: null
            },
            data: {
                failedLoginCount: {
                    increment: 1,
                },
            }
        })
        
        if (updated.count === 0) {
            return;
        }

        await tx.authUser.updateMany({
            where: {
                id: userId,
                passwordHash: verifiedPasswordHash,
                lockedUntil: null,
                failedLoginCount: {
                    gte: authConfig.maxFailedLoginAttempts,
                },
            },
            data: {
                lockedUntil,
            },
        })
    })
}