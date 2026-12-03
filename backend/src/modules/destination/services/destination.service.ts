import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { randomInt } from "node:crypto";
import { getPostImageUrl } from "../../post/services/post-image.service.js";
import { matchesTravelSearch, pageTravelMatches, planTravelSearch, travelSearchCandidateLimit } from "../../search/travel-search.js";

import type { DestinationListInput } from "../schemas/destination.schemas.js";
import { createDestinationPhotoLookup } from "./destination-photo-provider.js";

const lookupDestinationPhoto = createDestinationPhotoLookup();

export async function getDestinationPreview(destinationId: string) {
    const postId = await prisma.$transaction(async tx => {
        const destination = await tx.destination.findUnique({ where: { id: destinationId }, select: { id: true } });
        if (!destination) throw new AppError({ statusCode: 404, code: "DESTINATION_NOT_FOUND", message: "Destination not found." });
        const where: Prisma.PostWhereInput = {
            destinationId, suspendedAt: null, author: { status: "ACTIVE" },
            imageKey: { not: null }, imageMimeType: { in: ["image/jpeg", "image/png", "image/webp"] },
        };
        const count = await tx.post.count({ where });
        if (!count) return null;
        const post = await tx.post.findFirst({ where, select: { id: true }, orderBy: { id: "asc" }, skip: randomInt(count) });
        return post?.id ?? null;
    }, { isolationLevel: "RepeatableRead" });
    if (!postId) return { preview: null };
    try {
        // Re-check visibility before signing; never expose a suspended post's image.
        return { preview: { postId, ...await getPostImageUrl(postId, false) } };
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) return { preview: null };
        throw error;
    }
}

export async function getDestinationPhoto(destinationId: string) {
    const destination = await prisma.destination.findUnique({
        where: { id: destinationId },
        select: { provider: true, canonicalPlaceId: true },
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

    const listing = {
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
        orderBy: [{ name: "asc" }, { id: "asc" }],
    } satisfies Prisma.DestinationFindManyArgs;

    const [items, total] = await prisma.$transaction([
        prisma.destination.findMany({
            ...listing,
            where,
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.destination.count({
            where,
        }),
    ], {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    const fallback = total === 0 && input.q ? planTravelSearch(input.q) : null;
    if (fallback) {
        const candidates = await prisma.destination.findMany({
            ...listing,
            where: { ...where, OR: [
                { tags: { hasSome: fallback.topic.tags } },
                ...fallback.topic.evidence.flatMap(term => [
                    { name: { contains: term, mode: Prisma.QueryMode.insensitive } },
                    { summary: { contains: term, mode: Prisma.QueryMode.insensitive } },
                ]),
            ] },
            take: travelSearchCandidateLimit,
        });
        const matches = candidates.filter(place => matchesTravelSearch(fallback, place, place.tags, place.name, place.summary ?? ""));
        return pageTravelMatches(matches, input.page, input.pageSize);
    }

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
