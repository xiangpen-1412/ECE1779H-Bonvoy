type PlaceLocation = {
    name: string;
    subtitle?: string | null;
    country?: string | null;
    attribution?: string | null;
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

/** Geoapify's address line is display text. Accept only a bounded locality
 * shape with a country or Canadian administrative region as its anchor. */
export function placeLocality(place: PlaceLocation): string | null {
    if (!/^Powered by Geoapify(?:\s+·\s+|$)/u.test(place.attribution ?? "") || !place.subtitle) return null;
    const parts = place.subtitle.normalize("NFC").split(/[,，]/u).map(part => part.trim());
    if (parts.length > 3 || parts.some(part => !part)) return null;

    const tailCountry = countryCodes.get(placeKey(parts.at(-1) ?? ""));
    const country = countryCodes.get(placeKey(place.country ?? ""));
    if (tailCountry && country && tailCountry !== country) return null;
    if (tailCountry) parts.pop();
    if (!parts.length || parts.length > 2) return null;

    const [city, region] = parts;
    const province = canadianProvince(region ?? city);
    const canadian = (tailCountry ?? country) === "CA";
    const uniquelyCanadian = Boolean(province && (postal.test(region ?? city) ||
        Object.hasOwn(provinces, placeKey(region ?? city))));
    const canadianFormat = canadian || (uniquelyCanadian && !tailCountry && !country);
    if (!tailCountry && !(canadianFormat && province)) return null;
    if (parts.length === 1 && canadian && province) {
        return alreadyInName(place.name, province) ? null : province;
    }
    if (!isLocality(city) || region && !isLocality(region) && !(province && canadianFormat)) return null;

    const regionLabel = province && canadianFormat ? province : region;
    const components = [city, regionLabel].filter((part): part is string =>
        typeof part === "string" && !alreadyInName(place.name, part));
    return [...new Map(components.map(part => [placeKey(part), part])).values()].join(", ") || null;
}
