import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";
import {
    getPlaceRecord,
    placeSchema,
    placeUnavailable,
    requestGeoapify,
    toSuggestion,
} from "../../place/services/place.service.js";
import { features } from "./match.js";

const citiesSchema = z.object({
    results: z.array(z.object({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
    })),
});
const placesSchema = z.object({ features: z.array(z.object({ properties: z.unknown() })) });
const searchSchema = z.object({ results: z.array(z.unknown()) });
const restaurantCategories = ["catering.restaurant", "catering.fast_food", "catering.food_court"];
const restaurantAmenities = ["restaurant", "fast_food", "food_court"];

function toRestaurant(place: z.infer<typeof placeSchema>, verifiedBySearch = false) {
    const categories = place.categories ?? [];
    const specialties = categories.flatMap(category => restaurantCategories
        .filter(prefix => category.startsWith(prefix + "."))
        .map(prefix => category.slice(prefix.length + 1).split(".")[0]));
    const raw = place.datasource?.raw;
    const isRestaurant = verifiedBySearch || restaurantAmenities.includes(raw?.amenity ?? "")
        || categories.some(category => restaurantCategories.includes(category))
        || specialties.length > 0;
    if (!isRestaurant || !place.name?.trim()) return null;

    const suggestion = toSuggestion(place);
    if (!suggestion) return null;

    const cuisine = place.catering?.cuisine || raw?.cuisine || "";
    return {
        id: suggestion.placeId,
        name: suggestion.name,
        subtitle: suggestion.subtitle || null,
        city: place.city ?? place.town ?? place.village ?? null,
        region: place.state ?? null,
        country: place.country ?? null,
        attribution: suggestion.attribution,
        tags: features([...specialties, ...cuisine.split(/[;,]/)]),
    };
}

export type RestaurantPlace = NonNullable<ReturnType<typeof toRestaurant>>;

export async function getRestaurantPlace(id: string): Promise<RestaurantPlace> {
    const place = toRestaurant(await getPlaceRecord(id));
    if (!place) {
        throw new AppError({
            statusCode: 404,
            code: "RESTAURANT_NOT_FOUND",
            message: "This place is not in the restaurant catalog.",
        });
    }
    return place;
}

export async function findRestaurantsByCity(location: string, name?: string) {
    const cityResponse = await requestGeoapify("/v1/geocode/search", {
        text: location,
        type: "city",
        format: "json",
        limit: "1",
    });
    const cities = citiesSchema.safeParse(cityResponse);
    if (!cities.success) throw placeUnavailable();
    const city = cities.data.results[0];
    if (!city) return [];

    const center = `${city.lon},${city.lat}`;
    const params: Record<string, string> = {
        categories: restaurantCategories.join(","),
        filter: `circle:${center},10000`,
        bias: `proximity:${center}`,
        conditions: "named",
        limit: name ? "25" : "60",
    };
    if (name) params.name = name;

    const response = placesSchema.safeParse(await requestGeoapify("/v2/places", params));
    if (!response.success) throw placeUnavailable();

    return response.data.features.flatMap(feature => {
        const parsed = placeSchema.safeParse(feature.properties);
        const restaurant = parsed.success ? toRestaurant(parsed.data, true) : null;
        return restaurant ? [restaurant] : [];
    });
}

export async function findRestaurantsByName(name: string) {
    const response = searchSchema.safeParse(await requestGeoapify("/v1/geocode/autocomplete", {
        text: name,
        type: "amenity",
        format: "json",
        limit: "5",
    }));
    if (!response.success) throw placeUnavailable();

    const candidates = response.data.results.flatMap(result => {
        const parsed = placeSchema.safeParse(result);
        return parsed.success ? [parsed.data.place_id] : [];
    });
    const details = await Promise.all(candidates.map(async id => {
        try {
            return await getRestaurantPlace(id);
        } catch (error) {
            if (error instanceof AppError && error.statusCode === 404) return null;
            throw error;
        }
    }));
    return details.filter(place => place !== null);
}
