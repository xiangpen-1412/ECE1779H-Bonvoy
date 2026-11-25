import { request } from "@/lib/request/request";

export type TasteKind = "destination" | "restaurant";
export type TasteRating = "liked" | "okay" | "disliked";

export type TasteMatch = {
    score: number | null;
    confidence: "none" | "low" | "medium" | "high";
    reasons: string[];
};

export type TasteItem = {
    id: string;
    kind: TasteKind;
    name: string;
    subtitle: string | null;
    tags: string[];
    attribution: string | null;
    rating: TasteRating | null;
    match: TasteMatch;
    slug?: string;
    country?: string | null;
    summary?: string | null;
};

type RestaurantSearch = { items: TasteItem[]; providerUnavailable?: boolean };
type ComparisonCandidate = { id: string; name: string; subtitle: string | null };

type Recommendations = {
    destinations: TasteItem[];
    restaurants: TasteItem[];
    restaurantLocation: string | null;
    restaurantProviderUnavailable: boolean;
};

const base = "/api/taste";
const itemsPath = (kind: TasteKind) => base + (kind === "destination" ? "/destinations" : "/restaurants");
const itemPath = (kind: TasteKind, id: string) => itemsPath(kind) + "/" + encodeURIComponent(id);
const searchPath = (path: string, values: Record<string, string>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
        if (value) query.set(key, value);
    }
    return query.size ? path + "?" + query : path;
};

export const tasteKey = (viewerId: string | null) => ["account", viewerId, "taste"] as const;

export const tasteApi = {
    destinations: (ids: string[], signal: AbortSignal) =>
        request<{ items: TasteItem[] }>(searchPath(itemsPath("destination"), { ids: ids.join(",") }), { signal }),
    restaurants: (location: string, q: string, signal: AbortSignal) =>
        request<RestaurantSearch>(searchPath(itemsPath("restaurant"), { location, q }), { signal }),
    restaurant: (id: string, signal: AbortSignal) => request<TasteItem>(itemPath("restaurant", id), { signal }),
    recommendations: (location: string, signal: AbortSignal) =>
        request<Recommendations>(searchPath(base + "/recommendations", { location }), { signal }),
    comparison: (kind: TasteKind, placeId: string, signal: AbortSignal) =>
        request<{ candidate: ComparisonCandidate | null }>(searchPath(base + "/comparisons", { kind, placeId }), { signal }),
    compare: (kind: TasteKind, placeId: string, otherPlaceId: string, preferredPlaceId: string) =>
        request<{ saved: true }>(base + "/comparisons", { method: "PUT", body: { kind, placeId, otherPlaceId, preferredPlaceId } }),
    rate: (kind: TasteKind, id: string, rating: TasteRating | null) =>
        request<TasteItem>(itemPath(kind, id) + "/rating", { method: "PUT", body: { rating } }),
};
