import assert from "node:assert/strict";
import { test } from "node:test";
import { placeLocality } from "./place-locality.ts";

const attribution = "Powered by Geoapify · © OpenStreetMap contributors";
const fromProvider = (name, subtitle, country) => placeLocality({ name, subtitle, country, attribution });

test("shows distinct verified localities for same-name results", () => {
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9, Canada"), "Toronto, ON");
    assert.equal(fromProvider("CN Tower", "Edmonton, Alberta, Canada", "Canada"), "Edmonton, AB");
    assert.equal(fromProvider("CN Tower", "290 Bremner Boulevard, Toronto, ON M5V 3L9, Canada", "Canada"), "Toronto, ON");
    assert.equal(fromProvider("Vanauley St / Queen St W - SMART", "7 Vanauley Street, Toronto, ON M5T 2H4, Canada", "Canada"), "Toronto, ON");
    assert.equal(fromProvider("CN Tower", "Toronto, Ontario", "Canada"), "Toronto, ON");
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9"), "Toronto, ON");
    assert.equal(fromProvider("Olympic Stadium", "Montréal, Québec, Canada"), "Montréal, QC");
    assert.equal(fromProvider("故宫博物院", "北京，中国", "China"), "北京");
    assert.equal(fromProvider("Positano", "84017 Positano SA, Italy", "Italy"), "SA, Italy");
    assert.equal(fromProvider("北京经济技术开发区", "100176 Daxing District, China", "China"), "Daxing District");
});

test("omits repeated components and uses the country when needed", () => {
    assert.equal(fromProvider("Toronto", "Toronto, Ontario, Canada"), "ON");
    assert.equal(fromProvider("CN Tower (Toronto, ON)", "Toronto, Ontario, Canada"), "Canada");
    assert.equal(fromProvider("Paris, France", "Paris, France"), null);
    assert.equal(fromProvider("West End", "Canada", "Canada"), "Canada");
    assert.equal(fromProvider("City Hall", "London, London, United Kingdom"), "London");
});

test("uses structured geography before a street address", () => {
    assert.equal(placeLocality({ name: "CN Tower", city: "Toronto", region: "Ontario", country: "Canada",
        subtitle: "290 Bremner Boulevard", attribution }), "Toronto, ON");
    assert.equal(placeLocality({ name: "Café", city: "Paris", region: "Île-de-France", country: "France" }), "Paris, Île-de-France");
});

test("falls back to the country when a locality cannot be read safely", () => {
    assert.equal(fromProvider("CN Tower", null, "Canada"), "Canada");
    assert.equal(placeLocality({ name: "CN Tower", subtitle: "Toronto, Ontario, Canada" }), null);
    assert.equal(fromProvider("CN Tower", "Toronto, Ontario, Canada", "United States"), "United States");
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9, United States"), "United States");
    assert.equal(fromProvider("CN Tower", "247 Queen St W, Ontario, Canada"), "ON");
    assert.equal(fromProvider("CN Tower", "Queen St, Ontario, Canada"), "ON");
    assert.equal(fromProvider("CN Tower", "A landmark surrounded by trees, Canada"), "Canada");
    assert.equal(fromProvider("CN Tower", "Waterfront landmark with skyline views"), null);
});
