import { AppError } from "../../../common/errors/app-error.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import { features } from "./match.js";

export type ComparisonKind = "destination" | "restaurant";

const placeSelect = { id: true, name: true, subtitle: true, country: true, attribution: true, tags: true } as const;
const restaurantSelect = { ...placeSelect, city: true, region: true } as const;
const destinationSelect = { ...restaurantSelect, countryCode: true } satisfies Prisma.DestinationSelect;
const comparisonSelect = {
    firstComparisons: { select: { secondId: true } },
    secondComparisons: { select: { firstId: true } },
} as const;

function chooseCandidate<Place extends { tags: string[] }>(place: Place, candidates: Place[]) {
    const sourceTags = new Set(features(place.tags));
    let best: Place | undefined;
    let bestOverlap = -1;

    for (const candidate of candidates) {
        const overlap = features(candidate.tags).filter((tag) => sourceTags.has(tag)).length;
        if (overlap > bestOverlap) {
            best = candidate;
            bestOverlap = overlap;
        }
    }

    if (!best) return null;

    const { tags: _tags, ...candidate } = best;
    return candidate;
}

function excludedIds(placeId: string, source: {
    firstComparisons: { secondId: string }[];
    secondComparisons: { firstId: string }[];
}) {
    return [placeId, ...source.firstComparisons.map(({ secondId }) => secondId), ...source.secondComparisons.map(({ firstId }) => firstId)];
}

export async function suggestComparison(userId: string, kind: ComparisonKind, placeId: string) {
    if (kind === "destination") {
        const source = await prisma.destinationTasteRating.findUnique({
            where: { userId_destinationId: { userId, destinationId: placeId } },
            select: { rating: true, destination: { select: destinationSelect }, ...comparisonSelect },
        });
        if (!source) return null;

        const alternatives = await prisma.destinationTasteRating.findMany({
            where: { userId, rating: source.rating, destinationId: { notIn: excludedIds(placeId, source) } },
            select: { destination: { select: destinationSelect } },
            orderBy: [{ updatedAt: "desc" }, { destinationId: "asc" }],
            take: 80,
        });
        return chooseCandidate(source.destination, alternatives.map(({ destination }) => destination));
    }

    const source = await prisma.restaurantTasteRating.findUnique({
        where: { userId_restaurantId: { userId, restaurantId: placeId } },
        select: { rating: true, restaurant: { select: restaurantSelect }, ...comparisonSelect },
    });
    if (!source) return null;

    const alternatives = await prisma.restaurantTasteRating.findMany({
        where: { userId, rating: source.rating, restaurantId: { notIn: excludedIds(placeId, source) } },
        select: { restaurant: { select: restaurantSelect } },
        orderBy: [{ updatedAt: "desc" }, { restaurantId: "asc" }],
        take: 80,
    });
    return chooseCandidate(source.restaurant, alternatives.map(({ restaurant }) => restaurant));
}

function unavailableComparison() {
    return new AppError({
        statusCode: 409,
        code: "TASTE_COMPARISON_UNAVAILABLE",
        message: "Give both places the same rating before comparing them.",
    });
}

export async function saveComparison(
    userId: string,
    kind: ComparisonKind,
    placeId: string,
    otherPlaceId: string,
    preferredPlaceId: string,
) {
    const [firstId, secondId] = placeId < otherPlaceId ? [placeId, otherPlaceId] : [otherPlaceId, placeId];
    const preferredFirst = preferredPlaceId === firstId;
    const pair = { userId, firstId, secondId };
    const upsert = { where: { userId_firstId_secondId: pair }, create: { ...pair, preferredFirst }, update: { preferredFirst } };

    try {
        await prisma.$transaction(async (tx) => {
            if (kind === "destination") {
                const ratings = await tx.destinationTasteRating.findMany({
                    where: { userId, destinationId: { in: [firstId, secondId] } },
                    select: { rating: true },
                });
                if (ratings.length !== 2 || ratings[0].rating !== ratings[1].rating) throw unavailableComparison();
                await tx.destinationTasteComparison.upsert(upsert);
            } else {
                const ratings = await tx.restaurantTasteRating.findMany({
                    where: { userId, restaurantId: { in: [firstId, secondId] } },
                    select: { rating: true },
                });
                if (ratings.length !== 2 || ratings[0].rating !== ratings[1].rating) throw unavailableComparison();
                await tx.restaurantTasteComparison.upsert(upsert);
            }
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") throw unavailableComparison();
        throw error;
    }
}

const weightSelect = {
    firstId: true,
    secondId: true,
    preferredFirst: true,
    first: { select: { rating: true } },
    second: { select: { rating: true } },
} as const;

export async function getComparisonWeights(userId: string, kind: ComparisonKind) {
    const query = { where: { userId }, select: weightSelect };
    const comparisons = kind === "destination"
        ? await prisma.destinationTasteComparison.findMany(query)
        : await prisma.restaurantTasteComparison.findMany(query);

    const preferences = new Map<string, number>();
    for (const { firstId, secondId, preferredFirst, first, second } of comparisons) {
        if (first.rating !== second.rating) continue;
        const weight = preferredFirst ? 1 : -1;
        preferences.set(firstId, (preferences.get(firstId) ?? 0) + weight);
        preferences.set(secondId, (preferences.get(secondId) ?? 0) - weight);
    }

    return new Map([...preferences].map(([id, balance]) => [id, 0.175 * Math.max(-2, Math.min(2, balance))]));
}
