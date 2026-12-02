import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";
import { getGeoapifyApiKey } from "../../../config/geoapify.js";
import { geoapifyPlaceIdSchema } from "../schemas/place.schemas.js";

export const placeSchema = z.object({
    place_id: geoapifyPlaceIdSchema,
    name: z.string().nullish(),
    address_line1: z.string().nullish(),
    address_line2: z.string().nullish(),
    formatted: z.string().nullish(),
    city: z.string().nullish(),
    town: z.string().nullish().catch(undefined),
    village: z.string().nullish().catch(undefined),
    district: z.string().nullish().catch(undefined),
    county: z.string().nullish().catch(undefined),
    state: z.string().nullish(),
    state_code: z.string().nullish().catch(undefined),
    country: z.string().nullish(),
    country_code: z.string().nullish().catch(undefined),
    categories: z.array(z.string()).nullish().catch(undefined),
    result_type: z.string().nullish().catch(undefined),
    catering: z.object({ cuisine: z.string().nullish() }).nullish().catch(undefined),
    datasource: z.object({
        attribution: z.string().nullish(),
        sourcename: z.string().nullish(),
        raw: z.object({
            amenity: z.string().nullish(),
            cuisine: z.string().nullish(),
            natural: z.string().nullish(),
            place: z.string().nullish(),
            tourism: z.string().nullish(),
        }).nullish().catch(undefined),
    }).nullish(),
});

const searchResponseSchema = z.object({
    results: z.array(z.unknown()),
});

const detailsResponseSchema = z.object({
    features: z.array(z.object({
        properties: z.looseObject({ feature_type: z.string() }),
    })),
});

export function placeUnavailable() {
    return new AppError({
        statusCode: 503,
        code: "PLACE_SERVICE_UNAVAILABLE",
        message: "Place lookup is temporarily unavailable.",
    });
}

function placeNotFound() {
    return new AppError({
        statusCode: 404,
        code: "PLACE_NOT_FOUND",
        message: "The selected place could not be found.",
    });
}

export async function requestGeoapify(
    path: "/v1/geocode/autocomplete" | "/v1/geocode/search" | "/v2/place-details" | "/v2/places",
    params: Record<string, string>,
): Promise<unknown> {
    const url = new URL(path, "https://api.geoapify.com");
    url.search = new URLSearchParams({ ...params, apiKey: getGeoapifyApiKey() }).toString();

    try {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(5000),
            redirect: "error",
        });

        if (path === "/v2/place-details" && (response.status === 400 || response.status === 404)) {
            throw placeNotFound();
        }

        if (!response.ok) {
            throw placeUnavailable();
        }

        return await response.json();
    } catch (error) {
        if (error instanceof AppError) {
            throw error;
        }

        throw placeUnavailable();
    }
}

export function toSuggestion(place: z.infer<typeof placeSchema>) {
    const name = place.name || place.address_line1 || place.formatted;

    if (!name) {
        return null;
    }

    const subtitle = place.address_line2 || [place.city, place.state, place.country]
        .filter((part) => part && part !== name)
        .join(", ");
    const source = place.datasource?.attribution || place.datasource?.sourcename;
    const city = place.city?.trim() || place.town?.trim() || place.village?.trim() ||
        place.district?.trim() || place.county?.trim() || null;
    const countryCode = place.country_code?.trim().toUpperCase();
    const stateCode = place.state_code?.trim().toUpperCase();
    const region = (countryCode === "CA" || countryCode === "US") && stateCode && /^[A-Z]{2}$/u.test(stateCode)
        ? stateCode
        : place.state?.trim() || null;

    return {
        placeId: place.place_id,
        name,
        subtitle,
        city,
        region,
        country: place.country?.trim() || null,
        attribution: source ? `Powered by Geoapify · ${source}` : "Powered by Geoapify",
    };
}

export async function searchPlaces(query: string) {
    const response = await requestGeoapify("/v1/geocode/autocomplete", {
        text: query,
        format: "json",
        limit: "5",
    });
    const result = searchResponseSchema.safeParse(response);

    if (!result.success) {
        throw placeUnavailable();
    }

    const items = [];

    for (const candidate of result.data.results) {
        const place = placeSchema.safeParse(candidate);

        if (place.success) {
            const suggestion = toSuggestion(place.data);
            if (suggestion) {
                items.push(suggestion);
            }
        }
    }

    return { items };
}

export async function getPlaceDetailsProperties(placeId: string) {
    const response = await requestGeoapify("/v2/place-details", {
        id: placeId,
        features: "details",
    });
    const result = detailsResponseSchema.safeParse(response);

    if (!result.success) {
        throw placeUnavailable();
    }

    const feature = result.data.features.find((item) => item.properties.feature_type === "details");
    if (!feature) {
        throw placeNotFound();
    }

    return feature.properties;
}

export async function getPlaceRecord(placeId: string) {
    const properties = await getPlaceDetailsProperties(placeId);
    const record = placeSchema.safeParse(properties);
    if (!record.success) {
        throw placeUnavailable();
    }

    return record.data;
}

export async function getPlaceDetails(placeId: string) {
    const details = await getPlaceRecord(placeId);
    const suggestion = toSuggestion(details);
    if (!suggestion) {
        throw placeUnavailable();
    }

    return {
        ...suggestion,
        canonicalPlaceId: details.place_id,
        placeId,
        tags: destinationTags(details),
    };
}

function destinationTags(place: z.infer<typeof placeSchema>) {
    const tags = new Set<string>();
    const raw = place.datasource?.raw;
    const categories = place.categories ?? [];
    if (["city", "town"].includes(raw?.place ?? place.result_type ?? "")) {
        tags.add("city");
    }
    if (categories.some(category => /^(?:natural|national_park|leisure\.park)(?:\.|$)/.test(category))) {
        tags.add("nature");
    }
    if (raw?.natural === "peak" || categories.some(category => /^natural\.(?:mountain|peak)(?:\.|$)/.test(category))) {
        tags.add("mountains");
        tags.add("nature");
    }
    if (raw?.natural === "beach" || categories.some(category => /^natural\.(?:beach|coast)(?:\.|$)/.test(category))) {
        tags.add("coast");
        tags.add("nature");
    }
    if (raw?.tourism === "museum" || categories.some(category => /^(?:heritage|entertainment\.(?:culture|museum))(?:\.|$)/.test(category))) {
        tags.add("culture");
    }
    if (raw?.amenity === "restaurant" || categories.some(category => /^catering(?:\.|$)/.test(category))) {
        tags.add("food");
    }
    return [...tags];
}
