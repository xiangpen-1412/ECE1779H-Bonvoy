import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";

import type { DestinationListInput } from "../schemas/destination.schemas.js";
import { createDestinationPhotoLookup } from "./destination-photo-provider.js";

const lookupDestinationPhoto = createDestinationPhotoLookup();

export async function getDestinationPhoto(destinationId: string) {
    const destination = await prisma.destination.findUnique({
        where: { id: destinationId },
        select: { provider: true, canonicalPlaceId: true, tags: true },
    });
    if (!destination) {
        throw new AppError({
            statusCode: 404,
            code: "DESTINATION_NOT_FOUND",
            message: "Destination not found.",
        });
    }
    return { photo: await lookupDestinationPhoto(destination) };
}

export async function getDestinations(input: DestinationListInput) {
    const where: Prisma.DestinationWhereInput = {};

    if (input.q) {
        where.OR = [
            {
                name: {
                    contains: input.q,
                    mode: "insensitive",
                },
            },
            {
                country: {
                    contains: input.q,
                    mode: "insensitive",
                },
            },
            {
                summary: {
                    contains: input.q,
                    mode: "insensitive",
                },
            },
        ];
    }

    if (input.tag) {
        where.tags = {
            has: input.tag,
        };
    }

    const [items, total] = await prisma.$transaction([
        prisma.destination.findMany({
            where,
            select: {
                id: true,
                slug: true,
                name: true,
                country: true,
                summary: true,
                subtitle: true,
                attribution: true,
                tags: true,
            },
            orderBy: [
                {
                    name: "asc",
                },
                {
                    id: "asc",
                },
            ],
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.destination.count({
            where,
        }),
    ], {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    return {
        items,
        page: input.page,
        pageSize: input.pageSize,
        total,
    };
}

export async function getDestination(destinationId: string) {
    const destination = await prisma.destination.findUnique({
        where: {
            id: destinationId,
        },
        select: {
            id: true,
            slug: true,
            name: true,
            country: true,
            summary: true,
            subtitle: true,
            attribution: true,
            tags: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    if (!destination) {
        throw new AppError({
            statusCode: 404,
            code: "DESTINATION_NOT_FOUND",
            message: "Destination not found.",
        });
    }

    const stats = await prisma.destinationVisit.aggregate({
        where: { destinationId },
        _avg: { rating: true },
        _count: { rating: true },
    });

    return {
        ...destination,
        averageRating: stats._avg.rating,
        ratingCount: stats._count.rating,
    };
}
