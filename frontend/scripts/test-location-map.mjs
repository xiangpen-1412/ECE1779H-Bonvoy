import assert from "node:assert/strict";
import { test } from "node:test";
import { locationMapResponse } from "../src/app/destination-location-map/location-map.ts";

const map = query => locationMapResponse(new URLSearchParams(query));

test("local SVG includes geographic boundaries, coordinates and an accessible location marker", async () => {
    const response = map("lat=43.65&lon=-79.38");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
    assert.match(response.headers.get("cache-control"), /max-age/);
    const svg = await response.text();
    assert.match(svg, /role="img" aria-labelledby="title description"/);
    assert.match(svg, /43.65°N · 79.38°W/);
    assert.match(svg, /<path d="M\d+ \d+l/);
    assert.doesNotMatch(svg, /<script|href=|<image|foreignObject/i);
});

test("both sides of the date line agree and both pole markers stay inside the picture", async () => {
    assert.equal(await map("lat=-16.8&lon=-180").text(), await map("lat=-16.8&lon=180").text());
    for (const lat of [-90, 90]) {
        const svg = await map("lat=" + lat + "&lon=179.99").text();
        const marker = /translate\(280 ([\d.]+)\)" aria-hidden/.exec(svg);
        assert.ok(marker && Number(marker[1]) > 12 && Number(marker[1]) < 288);
    }
});

test("rejects missing, ambiguous, out-of-range and nonnumeric coordinates", () => {
    for (const query of ["", "lat=&lon=4", "lat=1&lat=2&lon=0", "lat=91&lon=0",
        "lat=1&lon=-181", "lat=NaN&lon=3", "lat=0&lon=Infinity", "lat=2&lon=0x15",
        "lat=%3Csvg%3E&lon=0", "lat=2&lon=3&label=%3Cscript%3E"]) {
        assert.equal(map(query).status, 400, query);
    }
    assert.equal(map("lat=1e-7&lon=0").status, 200);
});
