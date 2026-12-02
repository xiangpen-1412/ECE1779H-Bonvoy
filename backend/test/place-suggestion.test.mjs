import assert from "node:assert/strict";
import test from "node:test";

import { placeSchema, toSuggestion } from "../src/modules/place/services/place.service.ts";

test("adds structured locality without shortening the provider address", () => {
    const subtitle = "290 Bremner Boulevard, Toronto, ON M5V 3L9, Canada";

    assert.deepEqual(toSuggestion(placeSchema.parse({
        place_id: "cn-tower-toronto",
        name: "CN Tower",
        address_line2: subtitle,
        city: " Toronto ",
        state: "Ontario",
        state_code: "on",
        country: "Canada",
        country_code: "ca",
    })), {
        placeId: "cn-tower-toronto",
        name: "CN Tower",
        subtitle,
        city: "Toronto",
        region: "ON",
        country: "Canada",
        attribution: "Powered by Geoapify",
    });
});

test("falls back to a town and full regional name with optional provider metadata", () => {
    const suggestion = toSuggestion(placeSchema.parse({
        place_id: "positano",
        name: "Positano",
        address_line2: "84017 Positano SA, Italy",
        city: " ",
        town: "Positano",
        state: "Campania",
        state_code: 42,
        country: "Italy",
        country_code: "it",
    }));

    assert.equal(suggestion?.city, "Positano");
    assert.equal(suggestion?.region, "Campania");
    assert.equal(suggestion?.country, "Italy");
});
