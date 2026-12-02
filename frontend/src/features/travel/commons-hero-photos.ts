import { randomInt } from "node:crypto";
import type { OnlineHeroPhoto } from "./hero-photo";

const categories = ["landscapes", "mountains", "coasts", "forests", "bodies of water"];
const indexLifetime = 5 * 60_000;
const refreshInterval = 60_000;
const photoLifetime = 5 * 60_000;
const poolLimit = 48;
const batchSize = 6;
const unsuitableTitle = /\b(?:portrait|selfie|logo|watermark|crowd|advertisement|derelict|demolition|interior)\b/i;
const indices = new Map<string, { ids: number[]; expiresAt: number }>();
let photos: { photo: OnlineHeroPhoto; expiresAt: number }[] = [];
let nextRefresh = 0;
let backoff = refreshInterval;
let inFlight: Promise<void> | null = null;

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
    continue?: { cmcontinue?: string };
    query?: {
        categorymembers?: { pageid: number; title: string }[];
        pages?: { pageid: number; title: string; imageinfo?: ImageInfo[] }[];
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
        if (Number.isFinite(retryAt)) nextRefresh = Math.max(nextRefresh, retryAt);
    }
    if (!response.ok) throw new Error("Commons HTTP " + response.status);
    const data: CommonsQuery = await response.json();
    if (data.error || !data.query) throw new Error("Commons query unavailable");
    return data;
}

async function categoryIds(category: string, signal: AbortSignal) {
    const cached = indices.get(category);
    if (cached && cached.expiresAt > Date.now()) return cached.ids;

    const ids: number[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 2; page++) {
        const result = await queryCommons({
            list: "categorymembers", cmtitle: "Category:Featured pictures of " + category,
            cmtype: "file", cmprop: "ids|title", cmlimit: "500", ...(cursor ? { cmcontinue: cursor } : {}),
        }, signal);
        for (const entry of result.query?.categorymembers ?? []) {
            if (Number.isSafeInteger(entry.pageid) && /\.(?:jpe?g|webp)$/i.test(entry.title)) ids.push(entry.pageid);
        }
        cursor = result.continue?.cmcontinue;
        if (!cursor) break;
    }
    indices.set(category, { ids, expiresAt: Date.now() + indexLifetime });
    return ids;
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

function validatePhoto(page: NonNullable<NonNullable<CommonsQuery["query"]>["pages"]>[number]): OnlineHeroPhoto | null {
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
        src: thumb.href,
        credit: {
            author, title: page.title.slice(5).replace(/\.(?:jpe?g|webp)$/i, ""),
            source: source.href, original: original.href, licenseUrl: license.href,
            license: match ? "CC " + match[1].toUpperCase() + " " + match[2] : "CC0 1.0",
        },
    };
}

async function refreshPhotos() {
    try {
        const signal = AbortSignal.timeout(7_000);
        const known = new Set(photos.map(({ photo }) => photo.id));
        for (const category of sample(categories, 2)) {
            const ids = await categoryIds(category, signal);
            const unseen = ids.filter(id => !known.has("commons-" + id));
            const selected = sample(unseen.length >= 24 ? unseen : ids, 32);
            if (!selected.length) continue;

            const result = await queryCommons({
                pageids: selected.join("|"), prop: "imageinfo", iiurlwidth: "1280",
                iiprop: "url|size|mime|mediatype|extmetadata",
                iiextmetadatafilter: "Artist|Attribution|LicenseUrl|Restrictions",
            }, signal);
            const usable = (result.query?.pages ?? []).map(validatePhoto).filter(photo => photo !== null);
            if (!usable.length) continue;

            const fresh = new Set(usable.map(photo => photo.id));
            const expiresAt = Date.now() + photoLifetime;
            photos = [...usable.map(photo => ({ photo, expiresAt })), ...photos.filter(entry => !fresh.has(entry.photo.id))]
                .slice(0, poolLimit);
            nextRefresh = Math.max(nextRefresh, Date.now() + refreshInterval);
            backoff = refreshInterval;
            return;
        }
        throw new Error("Commons returned no reusable photos");
    } catch {
        nextRefresh = Math.max(nextRefresh, Date.now() + backoff);
        backoff = Math.min(backoff * 2, 10 * 60_000);
    }
}

export async function commonsHeroBatch(recent: ReadonlySet<string>) {
    if (Date.now() >= nextRefresh) {
        inFlight ??= refreshPhotos().finally(() => { inFlight = null; });
        await inFlight;
    }
    photos = photos.filter(entry => entry.expiresAt > Date.now());
    const available = photos.filter(({ photo }) => !recent.has(photo.id));
    return sample((available.length ? available : photos).map(entry => entry.photo), batchSize);
}
