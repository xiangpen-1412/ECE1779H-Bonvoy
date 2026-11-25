import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";

import type { UserUpdateInput } from "../schemas/user.schemas.js";

export async function getProfile(userId: string) {
    const profile = await prisma.userProfiles.findUnique({
        where: {
            userId,
        },
        select: {
            userId: true,
            firstName: true,
            lastName: true,
            bio: true,
            interests: true,
            user: {
                select: {
                    email: true,
                },
            },
        },
    });

    if (!profile) {
        throw new AppError({
            statusCode: 404,
            code: "USER_PROFILE_NOT_FOUND",
            message: "User profile not found.",
        });
    }

    return {
        id: profile.userId,
        email: profile.user.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        bio: profile.bio,
        interests: profile.interests,
    };
}

export async function updateProfile(
    userId: string,
    input: UserUpdateInput,
) {
    try {
        const profile = await prisma.userProfiles.update({
            where: {
                userId,
            },
            data: {
                firstName: input.firstName,
                lastName: input.lastName,
                bio: input.bio,
                interests: input.interests,
            },
            select: {
                userId: true,
                firstName: true,
                lastName: true,
                bio: true,
                interests: true,
                user: {
                    select: {
                        email: true,
                    },
                },
            },
        });

        return {
            id: profile.userId,
            email: profile.user.email,
            firstName: profile.firstName,
            lastName: profile.lastName,
            bio: profile.bio,
            interests: profile.interests,
        };
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2025"
        ) {
            throw new AppError({
                statusCode: 404,
                code: "USER_PROFILE_NOT_FOUND",
                message: "User profile not found.",
            });
        }

        throw error;
    }
}
