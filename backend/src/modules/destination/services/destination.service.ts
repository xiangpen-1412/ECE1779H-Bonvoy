import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { randomInt } from "node:crypto";
import { getPostImageUrl } from "../../post/services/post-image.service.js";
import {
    matchesTravelSupplement, planTravelSupplement, suggestTravelQuery, supplementTravelPage,
    travelSearchCandidateLimit, travelSupplementEvidence, travelTagVariants,
} from "../../search/travel-search.js";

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

    const plan = input.q ? planTravelSupplement(input.q) : null;
    const result = await prisma.$transaction(async tx => {
        const [items, total] = await Promise.all([
            tx.destination.findMany({ ...listing, where, skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
            tx.destination.count({ where }),
        ]);
        const native = { items, total, page: input.page, pageSize: input.pageSize };
        if (!plan) return native;

        const { terms, tags } = travelSupplementEvidence(plan);
        const supplemental: Prisma.DestinationWhereInput = { ...where,
            ...(input.tag && plan.append ? { tags: { hasSome: travelTagVariants([input.tag]) } } : {}), OR: [
            { tags: { hasSome: tags } },
            ...terms.flatMap(term => {
                const contains = { contains: term, mode: Prisma.QueryMode.insensitive };
                return [{ name: contains }, { summary: contains }, { subtitle: contains }, { country: contains }];
            }),
        ] };
        return supplementTravelPage(native, {
            append: plan.append,
            candidates: cursor => tx.destination.findMany({ ...listing, where: supplemental,
                take: travelSearchCandidateLimit, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
            nativeIds: ids => tx.destination.findMany({ where: { ...where, id: { in: ids } }, select: { id: true } }),
            matches: place => matchesTravelSupplement(plan, place, place.tags, place.name, place.summary ?? "", "destination"),
        });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const suggestedQuery = result.total === 0 && input.q && !input.tag ? suggestTravelQuery(input.q) : undefined;
    return suggestedQuery ? { ...result, suggestedQuery } : result;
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
