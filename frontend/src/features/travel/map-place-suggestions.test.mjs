import assert from "node:assert/strict";
import test from "node:test";
import { groupMapSuggestions, mapPlaceLocality } from "./map-place-suggestions.ts";

const suggestion = (placeId, attributes) => ({
    placeId, name: "Norway", subtitle: null, attribution: "Powered by Geoapify", ...attributes,
});
const country = suggestion("country", { resultType: "country", country: "Norway", countryCode: "NO" });
const canada = suggestion("canada", { resultType: "village", country: "Canada", region: "PE", regionName: "Prince Edward Island" });
const iowa = suggestion("iowa", { resultType: "city", country: "United States", region: "IA", regionName: "Iowa" });
const unrelated = suggestion("iowa-park", { name: "Norway Park", resultType: "amenity", regionName: "Iowa" });

test("puts the exact country first and folds only genuine homonyms for unqualified country searches", () => {
    const candidates = [canada, country, iowa, unrelated, iowa];
    for (const query of [" NORWAY ", "挪威"]) {
        assert.deepEqual(groupMapSuggestions(query, candidates), {
            primary: [country, unrelated], alternatives: [canada, iowa], alternativesLabel: "Other places named Norway",
        });
    }
    assert.deepEqual(groupMapSuggestions("Norway, Iowa", candidates), {
        primary: [canada, country, iowa, unrelated], alternatives: [],
    });
});

test("keeps distinct places and labels their full verified region and country", () => {
    assert.equal(mapPlaceLocality(canada), "Prince Edward Island, Canada");
    assert.equal(mapPlaceLocality(iowa), "Iowa, United States");
    assert.equal(mapPlaceLocality(suggestion("old", { region: "PE", country: "Canada" })), "Canada");
    assert.equal(mapPlaceLocality(country), null);
    assert.equal(mapPlaceLocality(suggestion("no-country", { country: "US", countryCode: "US" })), "United States");
});
