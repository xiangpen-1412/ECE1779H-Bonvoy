export const topics = [
    {
        key: "cherry-blossoms",
        aliases: ["sakura", "hanami", "cherry blossoms", "cherry blossom", "樱花", "櫻花", "赏樱", "賞櫻"],
        evidence: ["cherry blossoms", "cherry blossom", "樱花", "櫻花", "赏樱", "賞櫻"],
        tags: ["cherry-blossoms", "cherry-blossom", "樱花", "櫻花"],
    },
    {
        key: "northern-lights",
        aliases: ["northern lights", "northern light", "aurora borealis", "极光", "極光", "北极光", "北極光"],
        evidence: ["northern lights", "northern light", "aurora borealis", "极光", "極光"],
        tags: ["northern-lights", "aurora-borealis", "北极光", "北極光"],
    },
    {
        key: "hiking",
        aliases: ["hiking", "hike", "hikes", "hiking trail", "hiking trails", "hiking route", "hiking routes", "徒步", "远足", "遠足"],
        evidence: ["hiking", "hike", "hikes", "mountain trail", "mountain trails", "徒步", "远足", "遠足"],
        tags: ["hiking", "hike", "hikes", "徒步", "远足", "遠足"],
        excludes: /\b(?:closed to (?:hiking|hikers)|(?:(?:hiking|mountain) )?trails? (?:are |is )?closed|(?:hiking|hike|trails?) (?:is |are )?(?:prohibited|banned|planned)|no (?:hikers|hiking) (?:allowed|permitted))\b|(?:徒步|远足|遠足)(?:区|區|路线|路線)?(?:关闭|關閉|禁止|暂停|暫停)|(?:禁止|暂停|暫停)(?:徒步|远足|遠足)/u,
    },
    {
        key: "autumn-foliage",
        aliases: ["maple leaves", "maple leaf", "maple foliage", "autumn foliage", "fall foliage", "枫叶", "楓葉", "红叶", "紅葉", "赏枫", "賞楓"],
        evidence: ["autumn foliage", "fall foliage", "autumn maple leaves", "red maple leaves", "maple foliage", "秋季红叶", "秋季紅葉", "赏枫", "賞楓"],
        contextualEvidence: { terms: ["maple leaves", "maple leaf", "枫叶", "楓葉", "红叶", "紅葉"],
            context: ["autumn", "fall colors", "fall colours", "turn red", "秋", "变红", "轉紅"] },
        tags: ["maple-leaves", "maple_leaves", "mapleleaves", "autumn-foliage", "autumn_foliage", "fall-foliage", "枫叶", "楓葉", "红叶", "紅葉", "赏枫", "賞楓"],
    },
];
const hanAliases = topics.flatMap(topic => topic.aliases.filter(value => /^\p{Script=Han}+$/u.test(value)))
    .sort((first, second) => second.length - first.length);

const geographicAliases: Readonly<Record<string, string>> = {
    日本: "japan", 挪威: "norway", 芬兰: "finland", 芬蘭: "finland", 瑞典: "sweden", 冰岛: "iceland", 冰島: "iceland",
    加拿大: "canada", 京都: "kyoto", 东京: "tokyo", 東京: "tokyo", 特罗姆瑟: "tromsø", 特羅姆瑟: "tromsø",
    tromso: "tromsø", 罗瓦涅米: "rovaniemi", 羅瓦涅米: "rovaniemi",
};

type Topic = (typeof topics)[number];
type Place = { name: string; country: string | null; subtitle: string | null };
export type TravelSearchPlan = { topic: Topic; geography?: string; append: boolean };
type LexicalPlan = { phrases: string[]; tags: string[]; append: true };
export type TravelSupplementPlan = TravelSearchPlan | LexicalPlan;
export const travelSearchCandidateLimit = 200;
const descriptionLimit = 280;
const lexicalStopWords = new Set(["a", "an", "and", "are", "at", "for", "in", "is", "of", "on", "or", "the", "this", "to", "with"]);

const commonPlurals = new Map<string, string>([
    ["bridge", "bridges"], ["castle", "castles"], ["city", "cities"], ["gallery", "galleries"],
    ["garden", "gardens"], ["island", "islands"], ["market", "markets"], ["museum", "museums"],
    ["park", "parks"], ["path", "paths"], ["route", "routes"], ["trail", "trails"], ["village", "villages"],
].flatMap(([single, plural]): [string, string][] => [[single, plural], [plural, single]]));

function enabled() {
    return process.env.BONVOY_TRAVEL_SEARCH_FALLBACK !== "false";
}

function normalize(value: string) {
    return value.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
}

function geographyKey(value: string) {
    const key = normalize(value);
    return Object.hasOwn(geographicAliases, key) ? geographicAliases[key] : key;
}

function oneTypo(input: string, target: string) {
    if (target.length < 5 || Math.abs(input.length - target.length) > 1) return false;
    const [shorter, longer] = input.length <= target.length ? [input, target] : [target, input];
    let index = 0;
    while (index < shorter.length && shorter[index] === longer[index]) index++;
    if (shorter.length < longer.length) return shorter.slice(index) === longer.slice(index + 1);
    // Transposition only for equal-length words. A substitution could turn "night" into "light".
    return index + 1 < shorter.length && shorter[index] === longer[index + 1] &&
        shorter[index + 1] === longer[index] && shorter.slice(index + 2) === longer.slice(index + 2);
}

function findTopic(phrase: string) {
    const exact = topics.find(topic => topic.aliases.includes(phrase));
    if (exact) return { topic: exact, append: true };
    if (!/^[a-z]+(?: [a-z]+)+$/u.test(phrase)) return;
    const words = phrase.split(" ");
    const matched = topics.filter(topic => topic.aliases.some(alias => {
        const expected = alias.split(" ");
        if (words.length !== expected.length) return false;
        const differences = expected.flatMap((word, index) => word === words[index] ? [] : [index]);
        return differences.length === 1 && oneTypo(words[differences[0]], expected[differences[0]]);
    }));
    return matched.length === 1 ? { topic: matched[0], append: false } : undefined;
}

function qualified(phrase: string, qualifier: string): TravelSearchPlan | null {
    const topic = findTopic(phrase);
    const geography = normalize(qualifier);
    return topic && /^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s.'’-]{1,59}$/u.test(geography)
        ? { ...topic, geography: geographyKey(geography) } : null;
}

export function planTravelSearch(query: string): TravelSearchPlan | null {
    if (!enabled()) return null;
    const phrase = normalize(query);
    const exact = findTopic(phrase);
    if (exact) return exact;

    const explicit = /^(.+?)(?: in | *, *)(.+)$/u.exec(phrase);
    if (explicit) return qualified(explicit[1], explicit[2]) ?? qualified(explicit[2], explicit[1]);

    const parts = phrase.split(" ");
    for (let index = 1; index < parts.length; index++) {
        const first = parts.slice(0, index).join(" ");
        const second = parts.slice(index).join(" ");
        const plan = qualified(first, second) ?? qualified(second, first);
        if (plan) return plan;
    }
    for (const alias of hanAliases) {
        if (phrase.startsWith(alias)) return qualified(alias, phrase.slice(alias.length));
        if (phrase.endsWith(alias)) return qualified(alias, phrase.slice(0, -alias.length).replace(/的$/u, ""));
    }
    return null;
}

function tokenize(value: string) {
    return normalize(value.replace(/[^\p{L}\p{M}\p{N}]+/gu, " "));
}

function containsPhrase(value: string, term: string) {
    return /\p{Script=Han}/u.test(term) ? value.includes(term) : ` ${value} `.includes(` ${term} `);
}

const contradictory = /\b(?:no|not|never|without|unlikely|cannot|elsewhere|rather than|instead|off[ -]limits)\b|n[’']t\b|不会|不會|不能|没有|沒有|看不到|无法|無法|而非|南[极極]光/u;
const displayOnly = /\b(?:replica|replicas|simulation|simulated|on display|(?:footage|videos?|documentar(?:y|ies)|photographs?) (?:of|showing))\b|(?:模型|影片|影像|仿制|仿製)/u;

export function containsTopic(sentence: string, topic: Topic) {
    const words = tokenize(sentence);
    const contextual = topic.contextualEvidence;
    return topic.evidence.some(term => containsPhrase(words, term)) || Boolean(contextual &&
        contextual.terms.some(term => containsPhrase(words, term)) &&
        contextual.context.some(term => containsPhrase(words, term)));
}

export function matchesTravelSearch(plan: TravelSearchPlan, place: Place | null, tags: string[], title: string, summary = "") {
    if (!matchesTravelGeography(plan, place)) return false;
    const sentences = (title + "\n" + summary).split(/[.!?;。！？；\n]+/u).map(normalize);
    if (plan.topic.excludes && sentences.some(sentence => plan.topic.excludes?.test(sentence))) return false;
    const statements = sentences.filter(sentence => containsTopic(sentence, plan.topic));
    if (statements.some(sentence => contradictory.test(sentence) || displayOnly.test(sentence))) return false;
    return statements.length > 0 || tags.some(tag => plan.topic.tags.includes(normalize(tag)));
}

export function matchesTravelGeography(plan: TravelSearchPlan, place: Place | null) {
    return !plan.geography || Boolean(place && [place.name, place.country, ...(place.subtitle ?? "").split(",")].some(
        value => value && geographyKey(value) === plan.geography,
    ));
}

export function planTravelSupplement(query: string): TravelSupplementPlan | null {
    if (!enabled()) return null;
    const topic = planTravelSearch(query);
    if (topic) return topic;
    if (/[,，]|\s+in\s+/iu.test(query)) return null;
    const phrase = tokenize(query);
    const words = phrase.split(" ");
    if (words.length > 4 || phrase.length > 64 || !words.some(word =>
        !lexicalStopWords.has(word) && (/\p{L}{4}/u.test(word) || /\p{Script=Han}{2}/u.test(word)))) return null;
    const last = words.at(-1) ?? "";
    const plural = commonPlurals.get(last);
    const withFinalWord = (word: string) => [...words.slice(0, -1), word].join(" ");
    const correction = !plural && words.length > 1 && /^[a-z]{6,}$/u.test(last)
        ? [...commonPlurals.keys()].filter(word => word.length >= 6 && word !== last && oneTypo(last, word)) : [];
    const phrases = [correction.length === 1 ? withFinalWord(correction[0]) : phrase];
    if (plural) phrases.push(withFinalWord(plural));
    const tags = [...new Set(phrases.flatMap(value => [value, value.replaceAll(" ", "_"), value.replaceAll(" ", "-")]))];
    return { phrases, tags, append: true };
}

export function travelSupplementEvidence(plan: TravelSupplementPlan) {
    const phrases = "topic" in plan ? [...plan.topic.evidence, ...(plan.topic.contextualEvidence?.terms ?? [])] : plan.phrases;
    const tags = "topic" in plan ? plan.topic.tags : plan.tags;
    const anchors = phrases.map(phrase => phrase.split(" ").reduce((longest, word) =>
        word.length > longest.length && !lexicalStopWords.has(word) ? word : longest, ""));
    return { terms: [...new Set(anchors)], tags: travelTagVariants(tags) };
}

export function travelTagVariants(tags: string[]) {
    // Imported structured tags may use title case. New posts already store normalized tags.
    return [...new Set(tags.flatMap(tag => [
        tag, tag.toUpperCase(), tag.replace(/(^|[ _-])\p{L}/gu, initial => initial.toUpperCase()),
    ]))];
}

export function matchesTravelSupplement(plan: TravelSupplementPlan, place: Place | null, tags: string[],
    title: string, description: string, kind: "destination" | "story") {
    const summary = kind === "destination" ? description : description.slice(0, descriptionLimit).split(/\n\s*(?:sources|credits)\b/iu)[0];
    if ("topic" in plan) return matchesTravelSearch(plan, place, tags, title, plan.append ? summary : "");
    const hits = (value: string) => plan.phrases.some(phrase => containsPhrase(tokenize(value), phrase));
    const statements = (title + "\n" + summary).split(/[.!?;。！？；\n]+/u).filter(hits);
    if (statements.some(value => contradictory.test(normalize(value)) || displayOnly.test(normalize(value)))) return false;
    const locality = kind === "destination" && place && [place.name, place.country, place.subtitle].some(value => value && hits(value));
    return Boolean(locality) || statements.length > 0 || tags.some(tag => plan.tags.includes(normalize(tag)));
}

export function suggestTravelQuery(query: string): string | undefined {
    if (!enabled()) return;
    const input = normalize(query);
    if (!/^[a-z]{6,}$/u.test(input) || findTopic(input)) return;
    const alternatives = topics.flatMap(topic => topic.aliases).filter(alias => {
        if (!/^[a-z]{6,}$/u.test(alias) || alias.length !== input.length) return false;
        const mismatch = [...alias].findIndex((letter, index) => letter !== input[index]);
        const pair = alias[mismatch] + input[mismatch];
        return (pair === "rl" || pair === "lr") && alias.slice(mismatch + 1) === input.slice(mismatch + 1);
    });
    if (alternatives.length !== 1) return;
    const [alias] = alternatives;
    return alias[0].toUpperCase() + alias.slice(1);
}

export function pageTravelMatches<T>(items: T[], page: number, pageSize: number) {
    return { items: items.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: items.length };
}

type SupplementalListing<Row> = {
    candidates: (cursor?: string) => Promise<Row[]>;
    nativeIds: (ids: string[]) => PromiseLike<{ id: string }[]>;
    matches: (row: Row) => boolean;
    append: boolean;
};

export async function supplementTravelPage<Row extends { id: string }>(
    native: { items: Row[]; total: number; page: number; pageSize: number },
    listing: SupplementalListing<Row>,
) {
    if (!listing.append) {
        if (native.total > 0) return native;
        // Keep the existing zero-native-hit topic typo scan to a single candidate batch.
        return pageTravelMatches((await listing.candidates()).filter(listing.matches), native.page, native.pageSize);
    }

    const start = Math.max(0, (native.page - 1) * native.pageSize - native.total);
    const capacity = native.pageSize - native.items.length;
    const items = [...native.items];
    let supplementalTotal = 0;
    let cursor: string | undefined;
    while (true) {
        const rows = await listing.candidates(cursor);
        const matches = rows.filter(listing.matches);
        const duplicates = native.total > 0 && matches.length > 0
            ? new Set((await listing.nativeIds(matches.map(row => row.id))).map(row => row.id)) : undefined;
        for (const row of matches) {
            if (duplicates?.has(row.id)) continue;
            if (supplementalTotal >= start && supplementalTotal < start + capacity) items.push(row);
            supplementalTotal++;
        }
        if (rows.length < travelSearchCandidateLimit) break;
        cursor = rows.at(-1)?.id;
    }
    return { ...native, items, total: native.total + supplementalTotal };
}
