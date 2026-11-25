import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import type { PostPageInput } from "../../post/schemas/post.schemas.js";
import { prepareDestination, resolveDestination } from "./resolve-destination.service.js";

function writeVisit(
    db: Prisma.TransactionClient,
    userId: string,
    destinationId: string,
    rating: number | null,
) {
    return db.destinationVisit.upsert({
        where: { userId_destinationId: { userId, destinationId } },
        create: { userId, destinationId, rating },
        update: { rating },
        select: { destinationId: true, rating: true, createdAt: true },
    });
}

export async function saveVisit(userId: string, destinationId: string, rating: number | null) {
    const destination = await prisma.destination.findUnique({
        where: { id: destinationId },
        select: { id: true },
    });

    if (!destination) {
        throw new AppError({
            statusCode: 404,
            code: "DESTINATION_NOT_FOUND",
            message: "Destination not found.",
        });
    }

    return writeVisit(prisma, userId, destinationId, rating);
}

export async function saveVisitByPlace(userId: string, placeId: string, rating: number | null) {
    const place = await prepareDestination(placeId);

    return prisma.$transaction(async (tx) => {
        const destinationId = await resolveDestination(tx, place);

        return writeVisit(tx, userId, destinationId, rating);
    });
}

export async function removeVisit(userId: string, destinationId: string) {
    await prisma.destinationVisit.deleteMany({ where: { userId, destinationId } });

    return { destinationId, visited: false };
}

export async function getVisits(userId: string, input: PostPageInput) {
    const [items, total] = await prisma.$transaction([
        prisma.destinationVisit.findMany({
            where: { userId },
            select: {
                destinationId: true,
                rating: true,
                createdAt: true,
                destination: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        country: true,
                        subtitle: true,
                        attribution: true,
                    },
                },
            },
            orderBy: [{ createdAt: "desc" }, { destinationId: "desc" }],
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.destinationVisit.count({ where: { userId } }),
    ], {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    return { items, page: input.page, pageSize: input.pageSize, total };
}
