import { AppError } from "../../../common/errors/app-error.js";
import type { Prisma, TasteRating } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import {
    findRestaurantsByCity,
    findRestaurantsByName,
    getRestaurantPlace,
    type RestaurantPlace,
} from "./restaurant-provider.js";
import { getComparisonWeights } from "./comparison.service.js";
import { buildDestinationTaste } from "./destination-match.js";
import { buildTaste, features, type TasteSignal } from "./match.js";

const ratingValues: Record<TasteRating, number> = { liked: 1, okay: 0, disliked: -1 };
const destinationSelect = {
    id: true,
    name: true,
    slug: true,
    summary: true,
    country: true,
    subtitle: true,
    attribution: true,
    tags: true,
} satisfies Prisma.DestinationSelect;
const outputLimit = 12;

type RestaurantSearch = { location?: string; q?: string };
type TasteProfile = ReturnType<typeof tasteProfile>;
type Destination = Prisma.DestinationGetPayload<{ select: typeof destinationSelect }>;

function tasteProfile(
    interests: string[],
    entries: { id: string; tags: string[]; rating: TasteRating; country?: string | null }[],
    comparisonWeights: Map<string, number>,
    previous: TasteSignal[] = [],
    createMatch: typeof buildDestinationTaste = buildTaste,
) {
    const ratings = new Map(entries.map(({ id, rating }) => [id, rating]));
    const signals: TasteSignal[] = entries.map(({ id, tags, rating, country }) => ({
        id,
        tags,
        country,
        value: ratingValues[rating] + (comparisonWeights.get(id) ?? 0),
    }));

    for (const visit of previous) {
        if (!ratings.has(visit.id)) signals.push(visit);
    }

    const match = createMatch(interests, signals);
    const positive = signals.filter(signal => signal.value > 0);
    const usefulTags = features([...interests, ...positive.flatMap(signal => signal.tags)]);
    const usefulCountries = [...new Set(positive.flatMap(({ country }) => country ? [country] : []))];
    return { ratings, match, usefulTags, usefulCountries };
}

async function destinationTaste(userId: string) {
    const [profile, ratings, visits, weights] = await Promise.all([
        prisma.userProfiles.findUnique({ where: { userId }, select: { interests: true } }),
        prisma.destinationTasteRating.findMany({
            where: { userId },
            select: { destinationId: true, rating: true, destination: { select: { tags: true, country: true } } },
        }),
        prisma.destinationVisit.findMany({
            where: { userId, rating: { not: null } },
            select: { destinationId: true, rating: true, destination: { select: { tags: true, country: true } } },
        }),
        getComparisonWeights(userId, "destination"),
    ]);

    return tasteProfile(
        profile?.interests ?? [],
        ratings.map(({ destinationId: id, destination, rating }) => ({ id, rating, ...destination })),
        weights,
        visits.map(({ destinationId: id, destination, rating }) => ({
            id,
            ...destination,
            value: ((rating ?? 3) - 3) / 2,
        })),
        buildDestinationTaste,
    );
}

async function restaurantTaste(userId: string) {
    const [profile, ratings, weights] = await Promise.all([
        prisma.userProfiles.findUnique({ where: { userId }, select: { interests: true } }),
        prisma.restaurantTasteRating.findMany({
            where: { userId },
            select: {
                restaurantId: true,
                rating: true,
                restaurant: { select: { tags: true, city: true, region: true, country: true } },
            },
            orderBy: [{ updatedAt: "desc" }, { restaurantId: "asc" }],
        }),
        getComparisonWeights(userId, "restaurant"),
    ]);
    const lastLocation = ratings.find(({ restaurant }) => restaurant.city)?.restaurant;
    const interests = profile?.interests.flatMap(interest => [
        interest,
        interest.replace(/\s+(?:food|cuisine)$/i, ""),
    ]) ?? [];

    return {
        ...tasteProfile(interests, ratings.map(({ restaurantId: id, restaurant, rating }) => ({
            id,
            rating,
            tags: restaurant.tags,
        })), weights),
        lastLocation: lastLocation
            ? [...new Set([lastLocation.city, lastLocation.region, lastLocation.country].filter(Boolean))].join(", ")
            : null,
    };
}

function destinationItem(destination: Destination, taste: TasteProfile) {
    return {
        ...destination,
        kind: "destination" as const,
        rating: taste.ratings.get(destination.id) ?? null,
        match: taste.match(destination),
    };
}

function restaurantItem(restaurant: RestaurantPlace, taste: TasteProfile) {
    return {
        ...restaurant,
        kind: "restaurant" as const,
        rating: taste.ratings.get(restaurant.id) ?? null,
        match: taste.match(restaurant),
    };
}

function uniqueById<T extends { id: string }>(items: T[]) {
    return [...new Map(items.map(item => [item.id, item])).values()];
}

function rankRecommendations<T extends { match: ReturnType<TasteProfile["match"]> }>(items: T[]) {
    return items.sort((a, b) =>
        (b.match.score ?? 50) - (a.match.score ?? 50)
        || Number(b.match.score !== null) - Number(a.match.score !== null),
    ).slice(0, outputLimit);
}

export async function getDestinationItems(userId: string, ids: string[]) {
    const [destinations, taste] = await Promise.all([
        prisma.destination.findMany({ where: { id: { in: ids } }, select: destinationSelect }),
        destinationTaste(userId),
    ]);
    const byId = new Map(destinations.map(item => [item.id, item]));
    return { items: ids.flatMap(id => {
        const item = byId.get(id);
        return item ? [destinationItem(item, taste)] : [];
    }) };
}

export async function rateDestination(userId: string, id: string, rating: TasteRating | null) {
    const destination = await prisma.destination.findUnique({ where: { id }, select: destinationSelect });
    if (!destination) {
        throw new AppError({
            statusCode: 404,
            code: "DESTINATION_NOT_FOUND",
            message: "Destination not found.",
        });
    }

    if (rating === null) {
        await prisma.destinationTasteRating.deleteMany({ where: { userId, destinationId: id } });
    } else {
        await prisma.destinationTasteRating.upsert({
            where: { userId_destinationId: { userId, destinationId: id } },
            create: { userId, destinationId: id, rating },
            update: { rating },
        });
    }

    return destinationItem(destination, await destinationTaste(userId));
}

function restaurantSearchFilter({ location, q }: RestaurantSearch): Prisma.TasteRestaurantWhereInput {
    const [city, ...area] = (location ?? "").split(",").map(part => part.trim()).filter(Boolean);
    return {
        name: q ? { contains: q, mode: "insensitive" } : undefined,
        city: city ? { equals: city, mode: "insensitive" } : undefined,
        AND: area.map(part => ({
            OR: [
                { region: { contains: part, mode: "insensitive" } },
                { country: { contains: part, mode: "insensitive" } },
            ],
        })),
    };
}

async function getRestaurantCandidates(input: RestaurantSearch, excludeRatedBy?: string) {
    let providerUnavailable = false;
    const remote = async () => {
        try {
            if (input.location) return await findRestaurantsByCity(input.location, input.q);
            if (input.q) return await findRestaurantsByName(input.q);
            return [];
        } catch (error) {
            if (!(error instanceof AppError) || error.statusCode !== 503) throw error;
            providerUnavailable = true;
            return [];
        }
    };
    const [stored, fetched] = await Promise.all([
        prisma.tasteRestaurant.findMany({
            where: {
                ...restaurantSearchFilter(input),
                tasteRatings: excludeRatedBy ? { none: { userId: excludeRatedBy } } : undefined,
            },
            orderBy: [{ name: "asc" }, { id: "asc" }],
            take: 120,
        }),
        remote(),
    ]);
    if (fetched.length) {
        await prisma.tasteRestaurant.createMany({ data: fetched, skipDuplicates: true });
    }

    return { candidates: uniqueById([...fetched, ...stored]), providerUnavailable };
}

export async function getRestaurants(userId: string, input: RestaurantSearch) {
    const [{ candidates, providerUnavailable }, taste] = await Promise.all([
        getRestaurantCandidates(input),
        restaurantTaste(userId),
    ]);
    return {
        items: candidates.slice(0, 30).map(restaurant => restaurantItem(restaurant, taste)),
        providerUnavailable,
    };
}

async function resolveRestaurant(id: string) {
    const stored = await prisma.tasteRestaurant.findUnique({ where: { id } });
    if (stored) return stored;

    const fetched = await getRestaurantPlace(id);
    await prisma.tasteRestaurant.createMany({ data: [fetched], skipDuplicates: true });
    return fetched;
}

export async function getRestaurant(userId: string, id: string) {
    const [restaurant, taste] = await Promise.all([resolveRestaurant(id), restaurantTaste(userId)]);
    return restaurantItem(restaurant, taste);
}

export async function rateRestaurant(userId: string, id: string, rating: TasteRating | null) {
    const restaurant = await resolveRestaurant(id);
    const restaurantId = restaurant.id;
    if (rating === null) {
        await prisma.restaurantTasteRating.deleteMany({ where: { userId, restaurantId } });
    } else {
        await prisma.restaurantTasteRating.upsert({
            where: { userId_restaurantId: { userId, restaurantId } },
            create: { userId, restaurantId, rating },
            update: { rating },
        });
    }

    return restaurantItem(restaurant, await restaurantTaste(userId));
}

export async function getDestinationRecommendations(userId: string) {
    const taste = await destinationTaste(userId);
    const where: Prisma.DestinationWhereInput = {
        visits: { none: { userId } },
        tasteRatings: { none: { userId } },
    };
    const candidatePool = {
        select: destinationSelect,
        take: 100,
        orderBy: [{ posts: { _count: "desc" } }, { name: "asc" }, { id: "asc" }],
    } satisfies Prisma.DestinationFindManyArgs;
    const relevantFilters: Prisma.DestinationWhereInput[] = [];
    if (taste.usefulTags.length) relevantFilters.push({ tags: { hasSome: taste.usefulTags } });
    if (taste.usefulCountries.length) relevantFilters.push({ country: { in: taste.usefulCountries, mode: "insensitive" } });
    const [relevant, fallback] = await Promise.all([
        relevantFilters.length ? prisma.destination.findMany({
            ...candidatePool,
            where: { ...where, OR: relevantFilters },
        }) : [],
        prisma.destination.findMany({
            ...candidatePool,
            where,
        }),
    ]);
    return rankRecommendations(uniqueById([...relevant, ...fallback]).map(destination => destinationItem(destination, taste)));
}

async function restaurantRecommendations(userId: string, location?: string) {
    const taste = await restaurantTaste(userId);
    const restaurantLocation = location ?? taste.lastLocation;
    const { candidates, providerUnavailable } = await getRestaurantCandidates({
        location: restaurantLocation ?? undefined,
    }, userId);
    const unrated = candidates.filter(candidate => !taste.ratings.has(candidate.id));
    return {
        restaurants: rankRecommendations(unrated.map(restaurant => restaurantItem(restaurant, taste))),
        restaurantLocation,
        restaurantProviderUnavailable: providerUnavailable,
    };
}

export async function getRecommendations(userId: string, location?: string) {
    const [destinations, restaurants] = await Promise.all([
        getDestinationRecommendations(userId),
        restaurantRecommendations(userId, location),
    ]);
    return { destinations, ...restaurants };
}
