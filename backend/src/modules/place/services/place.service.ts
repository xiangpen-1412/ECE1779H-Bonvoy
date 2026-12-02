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
    lat: z.number().min(-90).max(90).nullish().catch(undefined),
    lon: z.number().min(-180).max(180).nullish().catch(undefined),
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

type GeoapifyPlace = z.infer<typeof placeSchema>;

// Assigned ISO 3166-1 alpha-2 codes. ICU also recognizes reserved and retired region codes.
const countryCodes = new Set(`
    AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BU
    BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER
    ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID
    IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV
    LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR
    NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL
    SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC
    VE VG VI VN VU WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/u));
const duplicateDistanceMeters = 5;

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

export function toSuggestion(place: GeoapifyPlace) {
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
    const providerCountryCode = place.country_code?.trim().toUpperCase();
    const countryCode = providerCountryCode && countryCodes.has(providerCountryCode) ? providerCountryCode : undefined;
    const stateCode = place.state_code?.trim().toUpperCase();
    const regionName = place.state?.trim();
    const resultType = place.result_type?.trim();
    const region = (countryCode === "CA" || countryCode === "US") && stateCode && /^[A-Z]{2}$/u.test(stateCode)
        ? stateCode
        : regionName || null;

    return {
        placeId: place.place_id,
        name,
        subtitle,
        city,
        region,
        country: place.country?.trim() || null,
        attribution: source ? `Powered by Geoapify · ${source}` : "Powered by Geoapify",
        ...(countryCode && { countryCode }),
        ...(resultType && { resultType }),
        ...(regionName && { regionName }),
    };
}

type PlaceSuggestion = NonNullable<ReturnType<typeof toSuggestion>>;

function comparisonText(value?: string | null) {
    return value?.normalize("NFC").trim().toLowerCase().replace(/\s+/gu, " ") ?? "";
}

function duplicateIdentity(place: GeoapifyPlace, suggestion: PlaceSuggestion) {
    const name = comparisonText(place.name);
    const address = comparisonText(place.formatted);
    const type = comparisonText(suggestion.resultType);
    const city = comparisonText(suggestion.city);
    const regionName = comparisonText(suggestion.regionName);
    const country = comparisonText(suggestion.country);
    const { lat, lon } = place;
    if (!name || !address || name === address || !type || lat == null || lon == null ||
        (!city && !regionName) || (!country && !suggestion.countryCode)) return null;

    const key = JSON.stringify([
        name, address, type, city, comparisonText(suggestion.region), regionName, country, suggestion.countryCode,
    ]);
    return { key, lat, lon };
}

type DuplicateIdentity = NonNullable<ReturnType<typeof duplicateIdentity>>;

function isCoLocated(first: DuplicateIdentity, second: DuplicateIdentity) {
    const meanLatitudeRadians = (first.lat + second.lat) * Math.PI / 360;
    const distanceDegrees = Math.hypot(
        first.lat - second.lat,
        (first.lon - second.lon) * Math.cos(meanLatitudeRadians),
    );
    // Local distance approximation for near-identical provider geometry.
    return distanceDegrees * 111_700 <= duplicateDistanceMeters;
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

    const items: PlaceSuggestion[] = [];
    const placeIds = new Set<string>();
    const acceptedIdentities: DuplicateIdentity[] = [];

    for (const candidate of result.data.results) {
        const place = placeSchema.safeParse(candidate);
        if (!place.success) continue;

        const suggestion = toSuggestion(place.data);
        if (!suggestion || placeIds.has(suggestion.placeId)) continue;
        placeIds.add(suggestion.placeId);

        const identity = duplicateIdentity(place.data, suggestion);
        if (identity && acceptedIdentities.some(accepted => accepted.key === identity.key && isCoLocated(accepted, identity))) continue;

        items.push(suggestion);
        if (identity) acceptedIdentities.push(identity);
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

function destinationTags(place: GeoapifyPlace) {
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
