import { createHash, randomInt } from "node:crypto";
import type { OnlineHeroPhoto } from "./hero-photo";

const categories = ["landscapes", "mountains", "coasts", "forests", "bodies of water"];
const indexLifetime = 6 * 60 * 60_000;
const refreshInterval = 60_000;
const refillCooldown = 15_000;
const photoLifetime = 30 * 60_000;
const poolLimit = 48;
const batchSize = 6;
const targetSize = 22;
const boundaryUrl = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson";
const boundaryHash = "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb";
const unsuitableTitle = /\b(?:portrait|selfie|logo|watermark|crowd|advertisement|derelict|demolition|interior)\b/i;
const indices = new Map<string, { ids: number[]; expiresAt: number }>();
let photos: { photo: OnlineHeroPhoto; expiresAt: number }[] = [];
let nextRefresh = 0;
let nextRefill = 0;
let blockedUntil = 0;
let backoff = refreshInterval;
let inFlight: Promise<void> | null = null;
let boundaries: Country[] | null = null;

type Point = [longitude: number, latitude: number];
type Polygon = Point[][];
type Country = { code: string; name: string; polygons: Polygon[] };
type CommonsCoordinate = { lat: number; lon: number; country?: string; globe?: string };
type GlobeCoordinate = { latitude: number; longitude: number; precision: number; globe?: string };
type CoordinateStatement = {
    rank?: string;
    mainsnak?: { datavalue?: { type?: string; value?: GlobeCoordinate } };
};
type MediaInfo = { statements?: Record<string, CoordinateStatement[]> };

type ImageInfo = {
    width: number;
    height: number;
    thumbwidth?: number;
    thumbheight?: number;
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
    mime?: string;
    mediatype?: string;
    extmetadata?: Record<string, { value?: string }>;
};
type CommonsQuery = {
    entities?: Record<string, MediaInfo>;
    query?: {
        search?: { pageid: number; title: string }[];
        pages?: { pageid: number; title: string; imageinfo?: ImageInfo[]; coordinates?: CommonsCoordinate[] }[];
    };
    error?: { code?: string };
};

function sample<T>(values: T[], count: number) {
    const shuffled = values.slice();
    for (let index = 0; index < Math.min(count, shuffled.length); index++) {
        const other = randomInt(index, shuffled.length);
        [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    return shuffled.slice(0, count);
}

async function queryCommons(params: Record<string, string>, signal: AbortSignal) {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", maxlag: "5", ...params }).toString();
    const response = await fetch(url, {
        headers: { "User-Agent": "Bonvoy/1.0 (https://github.com/xiangpen-1412/ECE1779H-Bonvoy)" },
        cache: "no-store", redirect: "error", signal,
    });
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) {
        const retryAt = /^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter);
        if (Number.isFinite(retryAt)) blockedUntil = Math.max(blockedUntil, retryAt);
    }
    if (!response.ok) throw new Error("Commons HTTP " + response.status);
    const data: CommonsQuery = await response.json();
    if (data.error || (!data.query && !data.entities)) throw new Error("Commons query unavailable");
    return data;
}

async function categoryIds(category: string, signal: AbortSignal) {
    const cached = indices.get(category);
    if (cached && cached.expiresAt > Date.now()) return cached.ids;

    const result = await queryCommons({
        list: "search", srnamespace: "6", srprop: "", srlimit: "400",
        srsearch: 'incategory:"Featured pictures of ' + category +
            '" haswbstatement:P1259 filemime:"image/jpeg" filew:>999 fileh:>599',
    }, signal);
    const ids = (result.query?.search ?? [])
        .filter(entry => Number.isSafeInteger(entry.pageid) && /\.jpe?g$/i.test(entry.title))
        .map(entry => entry.pageid);
    indices.set(category, { ids, expiresAt: Date.now() + indexLifetime });
    return ids;
}

async function countryBoundaries(signal: AbortSignal) {
    if (boundaries) return boundaries;
    const response = await fetch(boundaryUrl, { cache: "no-store", redirect: "error", signal });
    if (!response.ok || Number(response.headers.get("content-length")) > 5_000_000) {
        await response.body?.cancel();
        throw new Error("Country boundary data unavailable");
    }
    const body = await response.text();
    if (createHash("sha256").update(body).digest("hex") !== boundaryHash) {
        throw new Error("Country boundary data changed");
    }
    const data: { features: {
        properties: { ISO_A2_EH: string; NAME_EN: string };
        geometry: { type: "Polygon"; coordinates: Polygon } | { type: "MultiPolygon"; coordinates: Polygon[] };
    }[] } = JSON.parse(body);
    boundaries = data.features.flatMap(({ properties, geometry }) => {
        if (!/^[A-Z]{2}$/.test(properties.ISO_A2_EH) || !properties.NAME_EN) return [];
        const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
        return [{ code: properties.ISO_A2_EH, name: properties.NAME_EN, polygons }];
    });
    return boundaries;
}

function containsPoint([longitude, latitude]: Point, ring: Point[]) {
    let inside = false;
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
        const [x, y] = ring[index];
        const [previousX, previousY] = ring[previous];
        if ((y > latitude) !== (previousY > latitude) &&
            longitude < (previousX - x) * (latitude - y) / (previousY - y) + x) inside = !inside;
    }
    return inside;
}

function countryAt([lon, lat]: Point, countries: Country[]) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) >= 89 || Math.abs(lon) >= 179.5 ||
        (lat === 0 && lon === 0)) return null;

    // A small buffer avoids guessing where the cartographic boundary is generalized.
    const dy = 0.1;
    const dx = dy / Math.cos(lat * Math.PI / 180);
    const probes: Point[] = [[lon, lat], [lon + dx, lat], [lon - dx, lat], [lon, lat + dy], [lon, lat - dy]];
    const matches = countries.filter(country => country.polygons.some(([outer, ...holes]) =>
        probes.every(point => containsPoint(point, outer) && !holes.some(hole => containsPoint(point, hole)))));
    return matches.length === 1 ? matches[0] : null;
}

function structuredCountry(media: MediaInfo | undefined, coordinates: CommonsCoordinate[], countries: Country[]) {
    // P9149 denotes the depicted place. P1259 denotes the camera viewpoint.
    const claims = media?.statements;
    const points = [...(claims?.P9149 ?? []), ...(claims?.P1259 ?? [])]
        .filter(claim => claim.rank !== "deprecated" && claim.mainsnak?.datavalue?.type === "globecoordinate")
        .map(claim => claim.mainsnak?.datavalue?.value);
    if (!points.length) return null;
    const places = points.map(point => {
        if (!point || !point.globe?.endsWith("/Q2") || !Number.isFinite(point.precision) ||
            point.precision < 0 || point.precision > 0.02) return null;
        return countryAt([point.longitude, point.latitude], countries);
    });
    const place = places[0];
    if (!place || places.some(candidate => candidate?.code !== place.code)) return null;
    if (coordinates.some(coordinate => coordinate.globe === "earth" &&
        ((coordinate.country && coordinate.country !== place.code) ||
            countryAt([coordinate.lon, coordinate.lat], countries)?.code !== place.code))) return null;
    return place.name;
}

function webUrl(value?: string) {
    try {
        const url = new URL(value ?? "");
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) return null;
        url.search = "";
        url.hash = "";
        return url;
    } catch {
        return null;
    }
}

function validatePhoto(
    page: NonNullable<NonNullable<CommonsQuery["query"]>["pages"]>[number],
    location: string,
): OnlineHeroPhoto | null {
    const info = page.imageinfo?.[0];
    if (!Number.isSafeInteger(page.pageid) || !info || info.mediatype !== "BITMAP" ||
        !["image/jpeg", "image/webp"].includes(info.mime ?? "") || info.width < 1000 || info.height < 600 ||
        info.width / info.height < 1.25 || info.width / info.height > 2.8 ||
        !info.thumbwidth || !info.thumbheight || info.thumbwidth > 1920 ||
        !page.title.startsWith("File:") ||
        unsuitableTitle.test(page.title)) return null;

    const thumb = webUrl(info.thumburl);
    const original = webUrl(info.url);
    const source = webUrl(info.descriptionurl);
    const metadata = info.extmetadata;
    const license = webUrl(metadata?.LicenseUrl?.value);
    const author = metadata?.Artist?.value?.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&")
        .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!thumb || thumb.protocol !== "https:" || !["upload.wikimedia.org", "thumb.wikimedia.org"].includes(thumb.hostname) ||
        !/^\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\/[^/]+\.(?:jpe?g|webp)$/i.test(thumb.pathname) ||
        !original || original.origin !== "https://upload.wikimedia.org" ||
        !/^\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\.(?:jpe?g|webp)$/i.test(original.pathname) ||
        !source || source.origin !== "https://commons.wikimedia.org" || !source.pathname.startsWith("/wiki/File:") ||
        !author || author.length > 160 || metadata?.Restrictions?.value !== "" || metadata?.Attribution?.value?.trim() ||
        !license || license.hostname !== "creativecommons.org") return null;

    const match = /^\/licenses\/(by|by-sa)\/(2\.0|2\.5|3\.0|4\.0)\/?$/.exec(license.pathname);
    const cc0 = /^\/publicdomain\/zero\/1\.0\/?$/.test(license.pathname);
    if (!match && !cc0) return null;
    license.protocol = "https:";

    return {
        id: "commons-" + page.pageid,
        location,
        src: thumb.href,
        credit: {
            author, title: page.title.slice(5).replace(/\.(?:jpe?g|webp)$/i, ""),
            source: source.href, original: original.href, licenseUrl: license.href,
            license: match ? "CC " + match[1].toUpperCase() + " " + match[2] : "CC0 1.0",
        },
    };
}

async function refreshPhotos() {
    const usable: OnlineHeroPhoto[] = [];
    try {
        const signal = AbortSignal.timeout(8_000);
        nextRefill = Date.now() + refillCooldown;
        const [countries, landscapeIds] = await Promise.all([
            countryBoundaries(signal),
            categoryIds("landscapes", signal),
        ]);
        const category = sample(categories.filter(name => name !== "landscapes"), 1)[0];
        const categoryCatalog = photos.length ? await categoryIds(category, signal) : [];
        const ids = [...new Set([...categoryCatalog, ...landscapeIds])];
        const known = new Set(photos.map(({ photo }) => photo.id));
        const unseen = ids.filter(id => !known.has("commons-" + id));
        const selected = sample(unseen.length >= 32 ? unseen : ids, 96);
        for (let offset = 0; offset < selected.length && usable.length < targetSize && Date.now() >= blockedUntil; offset += 32) {
            const candidates = selected.slice(offset, offset + 32);
            const [metadata, entities] = await Promise.all([
                queryCommons({
                    pageids: candidates.join("|"), prop: "imageinfo|coordinates", iiurlwidth: "1280",
                    coprimary: "all", coprop: "country|globe",
                    iiprop: "url|size|mime|mediatype|extmetadata",
                    iiextmetadatafilter: "Artist|Attribution|LicenseUrl|Restrictions",
                }, signal),
                queryCommons({
                    action: "wbgetentities", ids: candidates.map(id => "M" + id).join("|"), props: "claims",
                }, signal),
            ]);
            for (const page of metadata.query?.pages ?? []) {
                const location = structuredCountry(entities.entities?.["M" + page.pageid], page.coordinates ?? [], countries);
                const photo = location && validatePhoto(page, location);
                if (photo) usable.push(photo);
            }
        }
        if (!usable.length) throw new Error("Commons returned no reusable photos");
        nextRefresh = Math.max(nextRefresh, Date.now() + refreshInterval);
        backoff = refreshInterval;
    } catch {
        blockedUntil = Math.max(blockedUntil, Date.now() + backoff);
        backoff = Math.min(backoff * 2, 10 * 60_000);
    }
    if (usable.length) {
        const fresh = new Set(usable.map(photo => photo.id));
        const expiresAt = Date.now() + photoLifetime;
        photos = [...usable.map(photo => ({ photo, expiresAt })), ...photos.filter(entry => !fresh.has(entry.photo.id))]
            .slice(0, poolLimit);
    }
}

export async function commonsHeroBatch(recent: ReadonlySet<string>) {
    const now = Date.now();
    photos = photos.filter(entry => entry.expiresAt > now);
    const available = () => photos.filter(({ photo }) => !recent.has(photo.id));
    if (now >= blockedUntil &&
        (now >= nextRefresh || (now >= nextRefill && available().length < batchSize))) {
        inFlight ??= refreshPhotos().finally(() => { inFlight = null; });
    }
    if (inFlight) {
        await inFlight;
    }
    return sample(available().map(entry => entry.photo), batchSize);
}
