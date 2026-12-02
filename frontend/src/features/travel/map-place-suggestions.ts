import type { PlaceSuggestion } from "./travel-api";

const localizedCountryNames = ["en", "zh-Hans", "zh-Hant"].map(language =>
    new Intl.DisplayNames([language], { type: "region", fallback: "none" }));

function nameKey(value: string) {
    return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
}

function namesForCountry(place: PlaceSuggestion) {
    const code = place.countryCode;
    const localized = code && /^[A-Z]{2}$/u.test(code) ? localizedCountryNames.map(names => names.of(code)) : [];
    return [place.name, place.country, ...localized].flatMap(name => name ? [nameKey(name)] : []);
}

export function groupMapSuggestions(query: string, items: PlaceSuggestion[]) {
    const unique = items.filter((place, index) => items.findIndex(item => item.placeId === place.placeId) === index);
    const searched = nameKey(query);
    const country = unique.find(place => place.resultType === "country" && namesForCountry(place).includes(searched));
    if (!country) return { primary: unique, alternatives: [] };

    const countryNames = namesForCountry(country);
    const alternatives = unique.filter(place => place.resultType !== "country" && countryNames.includes(nameKey(place.name)));
    const primary = [country, ...unique.filter(place => place !== country && !alternatives.includes(place))];
    const alternativesLabel = "Other places named " + country.name;
    return { primary, alternatives, alternativesLabel };
}

export function mapPlaceLocality(place: PlaceSuggestion) {
    const code = place.countryCode;
    const suppliedCountry = place.country?.trim();
    const country = suppliedCountry && !/^[A-Z]{2}$/iu.test(suppliedCountry)
        ? suppliedCountry : code && /^[A-Z]{2}$/u.test(code) ? localizedCountryNames[0].of(code) : null;
    const region = (place.regionName || place.region)?.trim();
    const regionName = region && !/^[A-Z]{2}$/iu.test(region) ? region : null;
    const names = new Set([nameKey(place.name)]);
    const locality = [];
    for (const part of [place.city?.trim(), regionName, country]) {
        if (!part || names.has(nameKey(part))) continue;
        names.add(nameKey(part));
        locality.push(part);
    }
    return locality.length ? locality.join(", ") : null;
}
