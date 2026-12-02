export type PlaceLocation = {
    name: string;
    subtitle?: string | null;
    country?: string | null;
    attribution?: string | null;
    city?: string | null;
    region?: string | null;
};

const provinces: Record<string, string> = {
    alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB",
    "newfoundland and labrador": "NL", "nova scotia": "NS", "northwest territories": "NT",
    nunavut: "NU", ontario: "ON", "prince edward island": "PE", quebec: "QC",
    saskatchewan: "SK", yukon: "YT",
};
const provinceCodes = new Set(Object.values(provinces));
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

function placeKey(value: string) {
    return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function isLocality(value: string) {
    return localityName.test(value) && !address.test(value) && !description.test(value) &&
        value.split(/\s+/u).length <= 6 && !countryCodes.has(placeKey(value));
}

function canadianProvince(value: string) {
    const withoutPostalCode = value.replace(postal, "");
    const key = placeKey(withoutPostalCode);
    return Object.hasOwn(provinces, key) ? provinces[key]
        : provinceCodes.has(withoutPostalCode) ? withoutPostalCode : undefined;
}

function alreadyInName(name: string, component: string) {
    if (/^[A-Z]{2}$/u.test(component)) {
        const fullName = Object.keys(provinces).find(region => provinces[region] === component);
        if (fullName && ` ${placeKey(name)} `.includes(` ${fullName} `)) return true;
        return name.split(/[,·()–]/u).some(part => part.trim() === component);
    }
    const key = placeKey(component);
    return Boolean(key) && ` ${placeKey(name)} `.includes(` ${key} `);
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

export function placeLocality(place: PlaceLocation): string | null {
    const country = place.country?.trim();
    const countryCode = countryCodes.get(placeKey(country ?? ""));
    const city = place.city?.trim();
    const region = place.region?.trim();
    const fromAddress = addressLocality(place, countryCode);
    const parts = city || region
        ? [city, region && countryCode === "CA" ? canadianProvince(region) ?? region : region]
        : [fromAddress.city, fromAddress.region, fromAddress.includeCountry ? fromAddress.country : undefined];
    const components = parts.filter((part): part is string =>
        typeof part === "string" && !alreadyInName(place.name, part));
    const locality = [...new Map(components.map(part => [placeKey(part), part])).values()].join(", ");
    if (locality) return locality;
    const countryLabel = country || fromAddress.country;
    return countryLabel && !alreadyInName(place.name, countryLabel) ? countryLabel : null;
}
