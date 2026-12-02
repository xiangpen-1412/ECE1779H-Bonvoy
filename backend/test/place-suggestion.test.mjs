import assert from "node:assert/strict";
import test from "node:test";

import { placeSchema, searchPlaces, toSuggestion } from "../src/modules/place/services/place.service.ts";

function stubGeoapify(t, results) {
    const previousKey = process.env.GEOAPIFY_API_KEY;
    process.env.GEOAPIFY_API_KEY = "fixture-key";
    t.after(() => {
        if (previousKey === undefined) delete process.env.GEOAPIFY_API_KEY;
        else process.env.GEOAPIFY_API_KEY = previousKey;
    });
    return t.mock.method(globalThis, "fetch", async () => Response.json({ results }));
}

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
        result_type: "amenity",
    })), {
        placeId: "cn-tower-toronto",
        name: "CN Tower",
        subtitle,
        city: "Toronto",
        region: "ON",
        country: "Canada",
        attribution: "Powered by Geoapify",
        countryCode: "CA",
        regionName: "Ontario",
        resultType: "amenity",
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
    assert.equal(suggestion?.regionName, "Campania");
    assert.equal(suggestion?.country, "Italy");
    assert.equal(suggestion?.countryCode, "IT");
});

test("keeps provider order and distinguishes the country of Norway from same-named towns", async (t) => {
    const town = (id, state, stateCode, country, countryCode, lat, lon) => ({
        place_id: id,
        name: "Norway",
        city: "Norway",
        state,
        state_code: stateCode,
        country,
        country_code: countryCode,
        formatted: `Norway, ${state}, ${country}`,
        result_type: "city",
        lat,
        lon,
    });
    const country = {
        place_id: "norway-country",
        name: "Norway",
        country: "Norway",
        country_code: "no",
        formatted: "Norway",
        result_type: "country",
        lat: 61,
        lon: 8,
    };
    const mock = stubGeoapify(t, [
        town("norway-pe", "Prince Edward Island", "pe", "Canada", "ca", 47, -64),
        country,
        town("norway-ia", "Iowa", "ia", "United States", "us", 41.9, -91.9),
        { ...country },
        town("norway-ny", "New York", "ny", "United States", "us", 43.2, -74.9),
    ]);

    const { items } = await searchPlaces("Norway");

    assert.equal(mock.mock.callCount(), 1);
    const [request] = mock.mock.calls[0].arguments;
    assert.equal(request.origin + request.pathname, "https://api.geoapify.com/v1/geocode/autocomplete");
    assert.equal(request.searchParams.get("text"), "Norway");
    assert.equal(request.searchParams.get("limit"), "5");
    assert.deepEqual(items.map(({ placeId, resultType, regionName, countryCode }) =>
        [placeId, resultType, regionName, countryCode]), [
        ["norway-pe", "city", "Prince Edward Island", "CA"],
        ["norway-country", "country", undefined, "NO"],
        ["norway-ia", "city", "Iowa", "US"],
        ["norway-ny", "city", "New York", "US"],
    ]);
});

const torontoTower = {
    place_id: "cn-tower-toronto",
    name: "CN Tower",
    city: "Toronto",
    state: "Ontario",
    state_code: "on",
    country: "Canada",
    country_code: "ca",
    formatted: "CN Tower, 290 Bremner Boulevard, Toronto, Ontario, Canada",
    result_type: "amenity",
    lat: 43.6426,
    lon: -79.3871,
};

test("folds a co-located full-address alias while preserving the distinct Edmonton tower", async (t) => {
    stubGeoapify(t, [
        torontoTower,
        {
            ...torontoTower,
            place_id: "cn-tower-toronto-alias",
            name: "  cn   tower ",
            formatted: " CN TOWER,  290 BREMNER BOULEVARD, TORONTO, ONTARIO, CANADA ",
            lat: torontoTower.lat + 0.00001,
        },
        {
            ...torontoTower,
            place_id: "cn-tower-edmonton",
            city: "Edmonton",
            state: "Alberta",
            state_code: "ab",
            formatted: "CN Tower, 10004 104 Avenue, Edmonton, Alberta, Canada",
            lat: 53.547,
            lon: -113.491,
        },
    ]);

    const { items } = await searchPlaces("CN Tower");

    assert.deepEqual(items.map(({ placeId }) => placeId), ["cn-tower-toronto", "cn-tower-edmonton"]);
});

test("keeps otherwise similar places when geography or full identity is inconclusive", async (t) => {
    const incomplete = {
        ...torontoTower,
        city: null,
        state: null,
        state_code: null,
        country: null,
        country_code: "zz",
        formatted: "CN Tower, 290 Bremner Boulevard",
    };
    stubGeoapify(t, [
        torontoTower,
        { ...torontoTower, place_id: "beyond-five-metres", lat: torontoTower.lat + 0.0001 },
        { ...torontoTower, place_id: "unknown-location", lat: "43.6426" },
        { ...torontoTower, place_id: "different-place-type", result_type: "building" },
        { ...incomplete, place_id: "incomplete-first" },
        { ...incomplete, place_id: "incomplete-second" },
    ]);

    const { items } = await searchPlaces("CN Tower");

    assert.deepEqual(items.map(({ placeId }) => placeId), [
        torontoTower.place_id, "beyond-five-metres", "unknown-location", "different-place-type",
        "incomplete-first", "incomplete-second",
    ]);
    assert.equal(items.at(-1).countryCode, undefined);
});
