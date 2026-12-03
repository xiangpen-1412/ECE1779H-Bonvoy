const topics = [
    {
        aliases: ["sakura", "hanami", "cherry blossoms", "cherry blossom", "樱花", "櫻花", "赏樱", "賞櫻"],
        evidence: ["cherry blossoms", "cherry blossom", "樱花", "櫻花", "赏樱", "賞櫻"],
        tags: ["cherry-blossoms", "cherry-blossom", "樱花", "櫻花"],
    },
    {
        aliases: ["northern lights", "northern light", "aurora borealis", "极光", "極光", "北极光", "北極光"],
        evidence: ["northern lights", "northern light", "aurora borealis", "极光", "極光"],
        tags: ["northern-lights", "aurora-borealis", "北极光", "北極光"],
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
export type TravelSearchPlan = { topic: Topic; geography?: string };
export const travelSearchCandidateLimit = 200;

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
    if (exact || !/^[a-z]+(?: [a-z]+)+$/u.test(phrase)) return exact;
    const words = phrase.split(" ");
    const matched = topics.filter(topic => topic.aliases.some(alias => {
        const expected = alias.split(" ");
        if (words.length !== expected.length) return false;
        const differences = expected.flatMap((word, index) => word === words[index] ? [] : [index]);
        return differences.length === 1 && oneTypo(words[differences[0]], expected[differences[0]]);
    }));
    return matched.length === 1 ? matched[0] : undefined;
}

function qualified(phrase: string, qualifier: string): TravelSearchPlan | null {
    const topic = findTopic(phrase);
    const geography = normalize(qualifier);
    return topic && /^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s.'’-]{1,59}$/u.test(geography)
        ? { topic, geography: geographyKey(geography) } : null;
}

export function planTravelSearch(query: string): TravelSearchPlan | null {
    if (process.env.BONVOY_TRAVEL_SEARCH_FALLBACK === "false") return null;
    const phrase = normalize(query);
    const exact = findTopic(phrase);
    if (exact) return { topic: exact };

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

function containsTopic(sentence: string, topic: Topic) {
    const words = " " + sentence.replace(/[^\p{L}\p{M}\p{N} ]/gu, " ").replace(/ +/gu, " ").trim() + " ";
    return topic.evidence.some(term => /\p{Script=Han}/u.test(term) ? words.includes(term) : words.includes(" " + term + " "));
}

export function matchesTravelSearch(plan: TravelSearchPlan, place: Place | null, tags: string[], title: string, summary = "") {
    if (plan.geography && (!place || ![place.name, place.country, ...(place.subtitle ?? "").split(",")].some(
        value => value && geographyKey(value) === plan.geography,
    ))) return false;
    const statements = (title + "\n" + summary).split(/[.!?;。！？；\n]+/u).map(normalize)
        .filter(sentence => containsTopic(sentence, plan.topic));
    const contradictory = /\b(?:no|not|never|without|unlikely|cannot|elsewhere|rather than|instead)\b|n[’']t\b|不会|不會|不能|没有|沒有|看不到|无法|無法|而非|南[极極]光/u;
    if (statements.some(sentence => contradictory.test(sentence))) return false;
    return statements.length > 0 || tags.some(tag => plan.topic.tags.includes(tag));
}

export function pageTravelMatches<T>(items: T[], page: number, pageSize: number) {
    return { items: items.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: items.length };
}
