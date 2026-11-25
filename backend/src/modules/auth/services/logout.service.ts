import { prisma } from "../../../lib/prisma.js";

import { hashOpaqueToken } from "../security/opaque-token.js";

export async function logoutSession(
    refreshToken: string | undefined,
): Promise<void> {
    if (!refreshToken) {
        return;
    }

    const refreshTokenHash = hashOpaqueToken(refreshToken);

    const session = await prisma.authSession.findUnique({
        where: {
            refreshTokenHash,
        },
        select: {
            id: true,
            issuedAt: true,
            revokedAt: true,
        },
    });

    if (!session || session.revokedAt !== null) {
        return;
    }

    const revokedAt = new Date(
        Math.max(
            Date.now(),
            session.issuedAt.getTime() + 1,
        ),
    );

    await prisma.authSession.updateMany({
        where: {
            id: session.id,
            refreshTokenHash,
            revokedAt: null,
        },
        data: {
            revokedAt,
        },
    });
}