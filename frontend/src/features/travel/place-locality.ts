export type PlaceLocation = {
    name: string;
    subtitle?: string | null;
    country?: string | null;
    countryCode?: string | null;
    attribution?: string | null;
    city?: string | null;
    region?: string | null;
    regionName?: string | null;
};

const provinces: Record<string, string> = {
    alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB",
    "newfoundland and labrador": "NL", "nova scotia": "NS", "northwest territories": "NT",
    nunavut: "NU", ontario: "ON", "prince edward island": "PE", quebec: "QC",
    saskatchewan: "SK", yukon: "YT",
};
const provinceCodes = new Set(Object.values(provinces));
const states: Record<string, string> = {
    alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
    connecticut: "CT", delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA",
    hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
    louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
    mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
    "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
    ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
    "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
    virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
    "american samoa": "AS", guam: "GU", "northern mariana islands": "MP", "puerto rico": "PR", "virgin islands": "VI",
};
const stateCodes = new Set(Object.values(states));
const countryCodes = new Map<string, string>([
    ["usa", "US"], ["united states of america", "US"], ["uk", "GB"], ["czech republic", "CZ"],
]);
const languages = ["en", "zh", "zh-Hant"].map(locale => new Intl.DisplayNames(locale, { type: "region", fallback: "none" }));
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
for (const first of letters) {
    for (const second of letters) {
        const code = first + second;
        if (code === "ZZ") continue;
        for (const language of languages) {
            const name = language.of(code);
            if (name) countryCodes.set(placeKey(name), code);
        }
    }
}

const localityName = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’\-]{0,69}$/u;
const address = /\b(?:street|road|avenue|boulevard|lane|drive|highway|suite|apartment|unit|building)\b|\b(?:st|rd|ave|blvd|ln|dr|ct|hwy|pkwy)\.?(?:$|\s+(?:n|s|e|w|north|south|east|west)\b)|(?:路|街|巷|弄|号|號)$/iu;
const description = /^(?:a|an)\s+|\b(?:located|surrounded|famous|known)\b/iu;
const postal = /\s+[ABCEGHJ-NPRSTVXY]\d[A-Z]\s?\d[A-Z]\d$/u;

function isoCountryCode(value: string | null | undefined) {
    const code = value?.trim().toUpperCase();
    if (!code || !/^[A-Z]{2}$/u.test(code) || code === "ZZ" || !languages[0].of(code)) return undefined;
    return code === "UK" ? "GB" : code;
}

function locationCountryCode(place: PlaceLocation) {
    return isoCountryCode(place.countryCode) ?? isoCountryCode(place.country) ?? countryCodes.get(placeKey(place.country ?? ""));
}

function placeKey(value: string) {
    return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function isLocality(value: string) {
    return localityName.test(value) && !address.test(value) && !description.test(value) &&
        value.split(/\s+/u).length <= 6 && !countryCodes.has(placeKey(value));
}

function canadianProvince(value: string) {
    const withoutPostalCode = value.replace(postal, "").replace(/^CA-/iu, "").trim();
    const key = placeKey(withoutPostalCode);
    return Object.hasOwn(provinces, key) ? provinces[key]
        : provinceCodes.has(withoutPostalCode.toUpperCase()) ? withoutPostalCode.toUpperCase() : undefined;
}

function americanState(value: string) {
    const withoutPostalCode = value.replace(/\s+\d{5}(?:-\d{4})?$/u, "").replace(/^US-/iu, "").trim();
    const key = placeKey(withoutPostalCode);
    return Object.hasOwn(states, key) ? states[key]
        : stateCodes.has(withoutPostalCode.toUpperCase()) ? withoutPostalCode.toUpperCase() : undefined;
}

function formatRegion(value: string | undefined, countryCode?: string) {
    if (!value) return undefined;
    return countryCode === "CA" ? canadianProvince(value) ?? value
        : countryCode === "US" ? americanState(value) ?? value : value;
}

function alreadyInName(name: string, component: string, countryCode?: string) {
    const key = placeKey(component);
    // A landmark can contain its city's name without already showing a locality:
    // "Toronto Zoo" still needs "Toronto, ON"; "Toronto" itself does not.
    return Boolean(key) && name.split(/[,·()–]/u).some(part => {
        const trimmed = part.trim();
        return placeKey(trimmed) === key || placeKey(formatRegion(trimmed, countryCode) ?? "") === key;
    });
}

type AddressLocality = { country?: string; city?: string; region?: string; includeCountry?: boolean };

function addressLocality(place: PlaceLocation, countryCode?: string): AddressLocality {
    if (!/^Powered by Geoapify(?:\s+·\s+|$)/u.test(place.attribution ?? "") || !place.subtitle) return {};
    const parts = place.subtitle.normalize("NFC").split(/[,，]/u).map(part => part.trim()).filter(Boolean);
    const tailCountry = parts.at(-1);
    const tailCode = countryCodes.get(placeKey(tailCountry ?? ""));
    if (tailCode && countryCode && tailCode !== countryCode) return {};
    if (tailCode) parts.pop();

    const last = parts.at(-1) ?? "";
    const province = canadianProvince(last);
    const code = tailCode ?? countryCode;
    const country = tailCode ? tailCountry : undefined;
    const hasCanadianPostalCode = postal.test(last);
    if (hasCanadianPostalCode && code && code !== "CA") return { country };
    const canadian = code === "CA" || (!code && (hasCanadianPostalCode || Object.hasOwn(provinces, placeKey(last))));
    if (canadian && province) {
        const city = parts.at(-2) ?? "";
        return { country, city: isLocality(city) ? city : undefined, region: province };
    }
    if (code === "US") {
        const state = americanState(last);
        if (state) {
            const city = parts.at(-2) ?? "";
            return { country, city: isLocality(city) ? city : undefined, region: state };
        }
    }
    if (!country) return {};

    const withoutPostalCode = last.replace(/^\d{4,6}\s+/u, "");
    const italianProvince = code === "IT" && withoutPostalCode !== last
        ? /^(.*?)\s+([A-Z]{2})$/u.exec(withoutPostalCode) : null;
    if (italianProvince && isLocality(italianProvince[1])) {
        return { country, city: italianProvince[1], region: italianProvince[2], includeCountry: true };
    }
    if (!isLocality(withoutPostalCode)) return { country };
    const previous = parts.at(-2) ?? "";
    return parts.length === 2 && isLocality(previous)
        ? { country, city: previous, region: withoutPostalCode }
        : { country, city: withoutPostalCode };
}

export function placeCountry(place: PlaceLocation): string | null {
    const supplied = place.country?.trim();
    const code = locationCountryCode(place);
    if (supplied && !isoCountryCode(supplied)) return supplied;
    return (code && languages[0].of(code)) || addressLocality(place, code).country || null;
}

export function placeLocality(place: PlaceLocation, { includeCountry = true }: { includeCountry?: boolean } = {}): string | null {
    const countryCode = locationCountryCode(place);
    const city = place.city?.trim();
    const region = place.regionName?.trim() || place.region?.trim();
    const fromAddress = addressLocality(place, countryCode);
    const parts = city || region
        ? [city, formatRegion(region, countryCode)]
        : [fromAddress.city, fromAddress.region, includeCountry && fromAddress.includeCountry ? fromAddress.country : undefined];
    const components = parts.filter((part): part is string =>
        typeof part === "string" && !alreadyInName(place.name, part, countryCode));
    const locality = [...new Map(components.map(part => [placeKey(part), part])).values()].join(", ");
    if (locality) return locality;
    const countryLabel = includeCountry ? placeCountry(place) : null;
    return countryLabel && !alreadyInName(place.name, countryLabel, countryCode) ? countryLabel : null;
}
