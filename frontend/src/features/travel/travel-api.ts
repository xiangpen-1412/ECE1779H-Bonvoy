import { request } from "@/lib/request/request";
import { isApiError } from "@/lib/api/api-erros";
import type { Query, QueryClient } from "@tanstack/react-query";
import type { CommonsPhoto } from "./hero-photo";

type ApiPage<T> = { items: T[]; page: number; pageSize: number; total: number };
export type Page<T> = { items: T[]; nextCursor: string | null; total: number };
export type Person = { id: string; firstName: string | null; lastName: string | null };
type PlaceRef = {
    id: string; slug: string; name: string; country: string | null; subtitle: string | null; attribution: string | null;
    city?: string | null; region?: string | null; countryCode?: string | null;
};
export type DestinationImage = Pick<CommonsPhoto, "id" | "src"> & {
    kind?: "map";
    objectPosition?: string;
    fallback?: DestinationImage;
    changes?: string;
    credit: Omit<CommonsPhoto["credit"], "original">;
};
type ApiDestination = PlaceRef & { summary: string | null; tags: string[]; averageRating?: number | null; ratingCount?: number };
export type Destination = ApiDestination & { coverImagePath: string | null };
export type PlaceSuggestion = {
    placeId: string; name: string; subtitle: string | null; attribution: string;
    country?: string | null; city?: string | null; region?: string | null;
    countryCode?: string; regionName?: string; resultType?: string;
};
type ImageMetadata = { mimeType: string; size: number };
type ApiPost = { id: string; title: string; author: Person; destination: PlaceRef | null; content?: string; excerpt?: string; tags: string[]; image: ImageMetadata | null; photos?: (ImageMetadata & { id: string })[]; createdAt: string; updatedAt: string; likeCount: number };
export type Post = Omit<ApiPost, "destination" | "content" | "excerpt"> & { destination: Destination | null; caption: string };
type ApiComment = { id: string; author: Person; content: string; createdAt: string };
export type Comment = Omit<ApiComment, "content"> & { body: string };

type BasePostInput = { title: string; content: string; tags?: string[] };
type PostInput = BasePostInput & ({ destinationId?: string | null; placeId?: never } | { placeId: string; destinationId?: never });
type Pagination = { cursor?: string | null; limit?: number };

function withQuery(path: string, values: Record<string, string | number | null | undefined>) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
        if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
    }
    return query.size ? path + "?" + query : path;
}
const destPath = (id: string) => "/api/destinations/" + encodeURIComponent(id);
const postPath = (id: string) => "/api/posts/" + encodeURIComponent(id);
const pagination = ({ cursor, limit }: Pagination) => ({ page: cursor ?? "1", pageSize: limit ?? 20 });
const covers: Record<string, string> = {
    banff: "/images/destinations/banff.webp",
    kyoto: "/images/destinations/kyoto.webp",
    dolomites: "/images/destinations/dolomites.webp",
    lisbon: "/images/destinations/lisbon.webp",
    "amalfi-coast": "/images/destinations/amalfi-coast.webp",
    "cinque-terre": "/images/destinations/cinque-terre.webp",
};
export const destinationCoverPath = (slug: string) => covers[slug] ?? null;

function destinationModel(destination: PlaceRef & Partial<ApiDestination>): Destination {
    return { ...destination, summary: destination.summary ?? null, tags: destination.tags ?? [], coverImagePath: destinationCoverPath(destination.slug) };
}
function postModel({ destination, content, excerpt, ...post }: ApiPost): Post {
    return { ...post, destination: destination ? destinationModel(destination) : null, caption: content ?? excerpt ?? "" };
}
function commentModel({ content, ...comment }: ApiComment): Comment { return { ...comment, body: content }; }
function pageModel<A, B>(page: ApiPage<A>, map: (item: A) => B): Page<B> {
    return { items: page.items.map(map), total: page.total, nextCursor: page.page * page.pageSize < page.total ? String(page.page + 1) : null };
}

export const travelApi = {
    destinations: async ({ q, tag, ...options }: Pagination & { q?: string; tag?: string }, signal?: AbortSignal) => {
        const page = await request<ApiPage<ApiDestination> & { suggestedQuery?: string }>(
            withQuery("/api/destinations", { ...pagination(options), q, tag }), { signal },
        );
        return { ...pageModel(page, destinationModel), suggestedQuery: page.suggestedQuery };
    },
    destination: async (id: string, signal?: AbortSignal) => destinationModel(await request<ApiDestination>(destPath(id), { signal })),
    destinationPhoto: async (id: string, signal?: AbortSignal) =>
        (await request<{ photo: DestinationImage | null }>(destPath(id) + "/photo", { signal })).photo,
    destinationPreview: async (id: string, signal?: AbortSignal) =>
        (await request<{ preview: { postId: string; url: string; expiresAt: string } | null }>(destPath(id) + "/preview", { signal })).preview,
    mapPlacePhoto: async (id: string, signal?: AbortSignal) =>
        (await request<{ photo: DestinationImage | null }>("/api/places/" + encodeURIComponent(id) + "/photo", { signal })).photo,
    places: (q: string, signal?: AbortSignal) =>
        request<{ items: PlaceSuggestion[] }>(withQuery("/api/places/search", { q }), { signal }),
    posts: async ({ destinationId, authorId, q, tag, ...options }: Pagination & { destinationId?: string; authorId?: string; q?: string; tag?: string }, signal?: AbortSignal) =>
        pageModel(await request<ApiPage<ApiPost>>(withQuery("/api/posts", { ...pagination(options), destinationId, authorId, q, tag }), { signal }), postModel),
    post: async (id: string, signal?: AbortSignal) => postModel(await request<ApiPost>(postPath(id), { signal })),
    savePost: async (body: PostInput, id?: string) =>
        postModel(await request<ApiPost>(id ? postPath(id) : "/api/posts", { method: id ? "PATCH" : "POST", body })),
    uploadImage: (id: string, file: File) => {
        const body = new FormData();
        body.set("file", file);
        return request<{ image: ImageMetadata }>(postPath(id) + "/image", { method: "PUT", body });
    },
    uploadImages: (id: string, files: File[], uploadId: string) => {
        const body = new FormData();
        files.forEach(file => body.append("files", file));
        return request<{ image: ImageMetadata; photos: (ImageMetadata & { id: string })[] }>(postPath(id) + "/images/" + encodeURIComponent(uploadId), { method: "PUT", body });
    },
    additionalImageUrl: (id: string, imageId: string, signal?: AbortSignal) => request<{ url: string; expiresAt: string }>(postPath(id) + "/images/" + encodeURIComponent(imageId) + "/url", { signal }),
    imageUrl: (id: string, signal?: AbortSignal) => request<{ url: string; expiresAt: string }>(postPath(id) + "/image-url", { signal }),
    downloadImageUrl: (id: string) => request<{ url: string; expiresAt: string }>(postPath(id) + "/image-url?download=true"),
    deletePost: (id: string) => request(postPath(id), { method: "DELETE" }),
    comments: async (id: string, cursor: string | null, signal?: AbortSignal) =>
        pageModel(await request<ApiPage<ApiComment>>(withQuery(postPath(id) + "/comments", pagination({ cursor })), { signal }), commentModel),
    addComment: async (id: string, content: string) => commentModel(await request<ApiComment>(postPath(id) + "/comments", { method: "POST", body: { content } })),
    deleteComment: (commentId: string) => request("/api/comments/" + encodeURIComponent(commentId), { method: "DELETE" }),
    liked: (id: string, signal?: AbortSignal) => request<{ liked: boolean }>(postPath(id) + "/like", { signal }),
    setLiked: (id: string, liked: boolean) => request<{ liked: boolean }>(postPath(id) + "/like", { method: liked ? "PUT" : "DELETE" }),
    visit: (id: string, rating: number | null) => request<{ destinationId: string; rating: number | null }>(destPath(id) + "/visit", { method: "PUT", body: { rating } }),
    visitPlace: (id: string, rating: number | null) => request<{ destinationId: string; rating: number | null }>("/api/destinations/by-place/" + encodeURIComponent(id) + "/visit", { method: "PUT", body: { rating } }),
    removeVisit: (id: string) => request(destPath(id) + "/visit", { method: "DELETE" }),
};

export function postKey(userId: string | null, view: "feed" | "detail", key?: string) {
    return ["account", userId, "posts", view, key ?? "all"];
}
function isPostsQuery(query: Query) { return query.queryKey[0] === "account" && query.queryKey[2] === "posts"; }
export function refreshPosts(client: QueryClient) {
    return client.invalidateQueries({ predicate: query => isPostsQuery(query) ||
        (query.queryKey[0] === "account" && ["destinations", "destination", "destination-preview", "author"].includes(String(query.queryKey[2]))) });
}
export function describeFailure(error: unknown, fallback: string) {
    return isApiError(error) && error.kind === "http" ? error.message : fallback;
}
