import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";
import { geoapifyPlaceIdSchema } from "../../place/schemas/place.schemas.js";
import { getPlaceDetailsProperties } from "../../place/services/place.service.js";

const commonsEndpoint = "https://commons.wikimedia.org/w/api.php";
const commonsAgent = "Bonvoy/1.0 (https://github.com/xiangpen-1412/ECE1779H-Bonvoy)";
const cacheLimit = 256;
const pendingLimit = 16;
const successLifetime = 24 * 60 * 60_000;
const missLifetime = 30 * 60_000;
const retryDelay = 15_000;
const maxResponseBytes = 256 * 1024;

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const providerDetails = z.object({
    place_id: geoapifyPlaceIdSchema,
    lat: latitude,
    lon: longitude,
    housenumber: z.string().nullish(),
    result_type: z.string().nullish(),
    categories: z.array(z.string()).nullish(),
    access: z.string().nullish(),
    restrictions: z.object({ access: z.string().nullish() }).nullish(),
    datasource: z.object({
        raw: z.object({
            "addr:housenumber": z.string().nullish(),
            "addr:housename": z.string().nullish(),
            access: z.string().nullish(),
            building: z.string().nullish(),
            place: z.string().nullish(),
            natural: z.string().nullish(),
        }).nullish(),
    }).nullish(),
});

type Coordinates = { lat: number; lon: number };

type CatalogPlace = {
    provider: string | null;
    canonicalPlaceId: string | null;
    tags: string[];
};

type DestinationPhoto = {
    id: string;
    src: string;
    credit: {
        author: string;
        title: string;
        source: string;
        original: string;
        license: string;
        licenseUrl: string;
    };
};

const settlements = /^(?:city|town|village|hamlet|municipality)$/u;
const settlementCategories = /^populated_place\.(?:city|town|village|hamlet|municipality)$/u;
const naturalCategories = /^(?:national_park|beach|island|leisure\.park(?:\.nature_reserve)?|natural\.(?:coastal|desert|forest|mountain|protected_area|sand|water|wetland)(?:\..*)?)$/u;
const naturalFeatures = /^(?:bay|beach|cape|cliff|glacier|heath|peak|ridge|sand|volcano|water|wetland|wood)$/u;
const privateCategories = /^(?:building|accommodation|residential)(?:\.|$)|^access\.(?:private|no|customers|permit)(?:\.|$)/u;
const publicAccess = /^(?:yes|public|permissive|designated)$/u;
const catalogGeographicTags = new Set(["city", "nature", "mountains", "coast"]);

function publicCoordinates(details: unknown, canonicalId: string) {
    const parsed = providerDetails.safeParse(details);
    if (!parsed.success || parsed.data.place_id !== canonicalId) return null;

    const place = parsed.data;
    const raw = place.datasource?.raw;
    const categories = place.categories ?? [];
    const access = [place.access, place.restrictions?.access, raw?.access];
    if (place.housenumber || raw?.["addr:housenumber"] || raw?.["addr:housename"] ||
        raw?.building && raw.building !== "no" ||
        /^(?:amenity|building|house|street|postcode|address)$/u.test(place.result_type ?? "") ||
        access.some(value => value && !publicAccess.test(value)) ||
        categories.some(category => privateCategories.test(category))) return null;

    const isSettlement = settlements.test(place.result_type ?? "") || settlements.test(raw?.place ?? "") ||
        categories.some(category => settlementCategories.test(category));
    const isNaturalPlace = naturalFeatures.test(raw?.natural ?? "") ||
        categories.some(category => naturalCategories.test(category));
    if (!isSettlement && !isNaturalPlace) return null;

    return {
        lat: place.lat,
        lon: place.lon,
        radius: isSettlement ? 2500 : 1200,
    };
}

const metadata = z.object({ value: z.string() }).optional();
const commonsPage = z.object({
    ns: z.literal(6),
    pageid: z.number().int().positive(),
    title: z.string(),
    coordinates: z.array(z.object({ lat: latitude, lon: longitude, globe: z.literal("earth") })),
    imageinfo: z.tuple([z.object({
        width: z.number().int().min(640),
        height: z.number().int().min(360),
        mime: z.literal("image/jpeg"),
        thumburl: z.string(),
        url: z.string(),
        descriptionurl: z.string(),
        extmetadata: z.object({
            Artist: metadata,
            ObjectName: metadata,
            ImageDescription: metadata,
            Categories: metadata,
            Attribution: metadata,
            LicenseShortName: metadata,
            LicenseUrl: metadata,
            Restrictions: metadata,
        }),
    })]),
});

const nonScenery = /\b(?:mapillary|street view|portraits?|selfies?|screenshots?|postcards?|logos?|flags? of|people (?:in|of)|photos? of people)\b/iu;
const scenery = /\b(?:architecture|buildings and structures|capitol|castles?|cathedrals?|church(?:es)?|cityscapes?|city halls?|civic cent(?:er|re)s?|town cent(?:er|re)s?|downtown|forest|gardens?|historic (?:district|places?)|landscapes?|mountains?|national parks?|panoramas?|panoramic|parks?|river|skyline|town squares?|waterfront|waterfalls?)\b/iu;

function distanceMeters(from: Coordinates, to: Coordinates) {
    const radians = Math.PI / 180;
    const haversine = Math.sin((to.lat - from.lat) * radians / 2) ** 2 +
        Math.cos(from.lat * radians) * Math.cos(to.lat * radians) *
        Math.sin((to.lon - from.lon) * radians / 2) ** 2;
    return 12_742_000 * Math.asin(Math.sqrt(Math.min(haversine, 1)));
}

function httpsUrl(value: string, hosts: readonly string[]) {
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || !hosts.includes(url.hostname) ||
            url.username || url.password || url.port || url.hash) return null;
        // Commons returns analytics parameters on file and thumbnail URLs.
        url.search = "";
        return url;
    } catch {
        return null;
    }
}

function plainText(value: string | undefined) {
    const entities: Record<string, string> = { amp: "&", apos: "'", quot: '"', nbsp: " ", lt: "<", gt: ">" };
    return (value ?? "")
        .replace(/<[^>]*>/gu, " ")
        .replace(/&(#(?:x[\da-f]+|\d+)|amp|apos|quot|nbsp|lt|gt);/giu, (entity, name: string) => {
            if (!name.startsWith("#")) return entities[name] ?? entity;
            const hexadecimal = name[1]?.toLowerCase() === "x";
            const point = Number.parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
            return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
        })
        .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
}

function licenseFor(name: string, url: string) {
    const match = name.match(/^CC (BY(?:-SA)?) (2\.0|2\.5|3\.0|4\.0)$/u);
    const zero = name === "CC0" || name === "CC0 1.0";
    if (!match && !zero) return null;
    const path = match ? "/licenses/" + match[1].toLowerCase() + "/" + match[2] : "/publicdomain/zero/1.0";
    try {
        const candidate = new URL(url);
        const providedPath = candidate.pathname.replace(/\/(?:deed(?:\.[a-z-]+)?|legalcode)?\/?$/u, "");
        if ((candidate.protocol !== "https:" && candidate.protocol !== "http:") ||
            candidate.hostname !== "creativecommons.org" || candidate.username || candidate.password ||
            candidate.port || providedPath !== path) return null;
    } catch {
        return null;
    }
    return { license: zero ? "CC0 1.0" : name, licenseUrl: "https://creativecommons.org" + path + "/" };
}

function parseCandidate(candidate: unknown, place: Coordinates & { radius: number }) {
    const parsed = commonsPage.safeParse(candidate);
    if (!parsed.success) return null;

    const page = parsed.data;
    const distance = Math.min(...page.coordinates.map(coordinate => distanceMeters(place, coordinate)));
    const info = page.imageinfo[0];
    if (distance > place.radius || info.width / info.height < 1.05 || info.width / info.height > 4) return null;

    const filename = page.title.match(/^File:(.+\.jpe?g)$/iu)?.[1];
    if (!filename) return null;

    const metadata = info.extmetadata;
    const title = plainText(metadata.ObjectName?.value) || filename.replace(/\.[^.]+$/u, "").replaceAll("_", " ");
    const subject = (title + " " + filename + " " + plainText(metadata.ImageDescription?.value)).replaceAll("_", " ");
    const categories = plainText(metadata.Categories?.value).replaceAll("_", " ");
    if (nonScenery.test(subject + " " + categories) || !scenery.test(subject + " " + categories)) return null;
    const sceneryScore = (scenery.test(subject) ? 1 : 0) +
        (/\b(?:featured pictures|quality images|historic places)\b/iu.test(categories) ? 1 : 0);
    const author = plainText(metadata.Attribution?.value) || plainText(metadata.Artist?.value);
    const license = licenseFor(plainText(metadata.LicenseShortName?.value), metadata.LicenseUrl?.value ?? "");
    if (!author || author.length > 250 || !title || title.length > 250 || !license ||
        plainText(metadata.Restrictions?.value)) return null;

    const thumbnail = httpsUrl(info.thumburl, ["thumb.wikimedia.org", "upload.wikimedia.org"]);
    const original = httpsUrl(info.url, ["upload.wikimedia.org"]);
    const source = httpsUrl(info.descriptionurl, ["commons.wikimedia.org"]);
    if (!thumbnail || !original || !source) return null;

    const originalFile = original.pathname.match(/^\/wikipedia\/commons\/([a-f0-9]\/[a-f0-9]{2}\/([^/]+))$/u);
    const thumbnailFile = thumbnail.pathname.match(/^\/wikipedia\/commons\/thumb\/([a-f0-9]\/[a-f0-9]{2}\/[^/]+)\/(?:640|800|960|1024|1280)px-([^/]+)$/u);
    if (!originalFile || !thumbnailFile) return null;

    try {
        const fileKey = (value: string) => value.normalize("NFC").replaceAll(" ", "_");
        const expected = fileKey(filename);
        if (decodeURIComponent(thumbnailFile[1]) !== decodeURIComponent(originalFile[1]) ||
            fileKey(decodeURIComponent(originalFile[2])) !== expected ||
            fileKey(decodeURIComponent(thumbnailFile[2])) !== expected ||
            fileKey(decodeURIComponent(source.pathname)) !== "/wiki/File:" + expected) return null;
    } catch {
        return null;
    }

    const photo: DestinationPhoto = {
        id: "commons-" + page.pageid,
        src: thumbnail.href,
        credit: { author, title, source: source.href, original: original.href, ...license },
    };
    return { distance, sceneryScore, photo };
}

class CommonsUnavailable extends Error {
    constructor(readonly retryAfter: string | null) {
        super("Commons image lookup temporarily unavailable.");
    }
}

const commonsResponse = z.object({
    error: z.unknown().optional(),
    query: z.object({ pages: z.array(z.unknown()) }).optional(),
});

async function boundedJson(response: Response) {
    if (!response.body || Number(response.headers.get("Content-Length")) > maxResponseBytes) {
        await response.body?.cancel();
        throw new CommonsUnavailable(null);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let json = "";
    try {
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > maxResponseBytes) {
                await reader.cancel();
                throw new CommonsUnavailable(null);
            }
            json += decoder.decode(chunk.value, { stream: true });
        }
        return JSON.parse(json + decoder.decode()) as unknown;
    } finally {
        reader.releaseLock();
    }
}

async function findCommonsPhoto(place: Coordinates & { radius: number }, request: typeof fetch) {
    const url = new URL(commonsEndpoint);
    const center = place.lat.toFixed(5) + "," + place.lon.toFixed(5);
    url.search = new URLSearchParams({
        action: "query",
        format: "json",
        formatversion: "2",
        generator: "search",
        gsrnamespace: "6",
        gsrlimit: "10",
        gsrsearch: "nearcoord:" + place.radius + "m," + center + ' filemime:"image/jpeg" filew:>639 fileh:>359',
        prop: "coordinates|imageinfo",
        coprimary: "primary",
        iiprop: "url|mime|size|extmetadata",
        iiurlwidth: "640",
        iiextmetadatafilter: "ObjectName|ImageDescription|Categories|Artist|Attribution|LicenseShortName|LicenseUrl|Restrictions",
        maxlag: "5",
    }).toString();
    const response = await request(url, {
        headers: { "User-Agent": commonsAgent },
        signal: AbortSignal.timeout(6000),
        redirect: "error",
    });
    if (!response.ok) {
        await response.body?.cancel();
        throw new CommonsUnavailable(response.headers.get("Retry-After"));
    }

    const result = commonsResponse.safeParse(await boundedJson(response));
    if (!result.success || result.data.error) {
        throw new CommonsUnavailable(response.headers.get("Retry-After"));
    }
    const candidates = (result.data.query?.pages ?? [])
        .map(candidate => parseCandidate(candidate, place))
        .filter(candidate => candidate !== null)
        .sort((a, b) => b.sceneryScore - a.sceneryScore || a.distance - b.distance);
    return candidates[0]?.photo ?? null;
}

type LookupOptions = {
    getPlaceRecord?: (canonicalId: string) => Promise<unknown>;
    fetch?: typeof fetch;
    now?: () => number;
};

export function createDestinationPhotoLookup({
    getPlaceRecord = getPlaceDetailsProperties,
    fetch: request = (...args) => fetch(...args),
    now = Date.now,
}: LookupOptions = {}) {
    const cache = new Map<string, { photo: DestinationPhoto | null; expires: number }>();
    const pending = new Map<string, Promise<DestinationPhoto | null>>();
    let retryAt = 0;

    async function discover(id: string) {
        try {
            const details = await getPlaceRecord(id);
            const location = publicCoordinates(details, id);
            if (!location) return null;
            if (now() < retryAt) return undefined;
            return findCommonsPhoto(location, request);
        } catch (error) {
            if (error instanceof AppError && error.code === "PLACE_NOT_FOUND") return null;
            throw error;
        }
    }

    return async (place: CatalogPlace): Promise<DestinationPhoto | null> => {
        if (place.provider !== "geoapify" || !place.tags.some(tag => catalogGeographicTags.has(tag))) return null;
        const id = geoapifyPlaceIdSchema.safeParse(place.canonicalPlaceId);
        if (!id.success) return null;

        const cached = cache.get(id.data);
        if (cached && cached.expires > now()) return cached.photo;
        cache.delete(id.data);

        const current = pending.get(id.data);
        if (current) return current;
        if (retryAt > now() || pending.size >= pendingLimit) return null;

        const lookup = discover(id.data)
            .then(photo => {
                if (photo === undefined) return null;
                if (cache.size >= cacheLimit) {
                    const oldestKey = cache.keys().next().value;
                    if (oldestKey) cache.delete(oldestKey);
                }
                cache.set(id.data, { photo, expires: now() + (photo ? successLifetime : missLifetime) });
                return photo;
            })
            .catch((error: unknown) => {
                const timestamp = now();
                const retry = error instanceof CommonsUnavailable ? error.retryAfter : null;
                const suggestedDelay = retry && /^\d+$/u.test(retry) ? Number(retry) * 1000 :
                    retry ? Date.parse(retry) - timestamp : 0;
                const delay = Math.max(retryDelay, Number.isFinite(suggestedDelay) ? suggestedDelay : 0);
                retryAt = Math.max(retryAt, timestamp + delay);
                return null;
            })
            .finally(() => pending.delete(id.data));
        pending.set(id.data, lookup);
        return lookup;
    };
}
