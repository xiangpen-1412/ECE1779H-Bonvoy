import assert from "node:assert/strict";
import { test } from "node:test";
import { placeLocality } from "./place-locality.ts";

const attribution = "Powered by Geoapify · © OpenStreetMap contributors";
const fromProvider = (name, subtitle, country) => placeLocality({ name, subtitle, country, attribution });

test("shows distinct verified localities for same-name results", () => {
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9, Canada"), "Toronto, ON");
    assert.equal(fromProvider("CN Tower", "Edmonton, Alberta, Canada", "Canada"), "Edmonton, AB");
    assert.equal(fromProvider("CN Tower", "Toronto, Ontario", "Canada"), "Toronto, ON");
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9"), "Toronto, ON");
    assert.equal(fromProvider("Olympic Stadium", "Montréal, Québec, Canada"), "Montréal, QC");
    assert.equal(fromProvider("故宫博物院", "北京，中国", "China"), "北京");
});

test("omits repeated name, country and locality parts", () => {
    assert.equal(fromProvider("Toronto", "Toronto, Ontario, Canada"), "ON");
    assert.equal(fromProvider("CN Tower (Toronto, ON)", "Toronto, Ontario, Canada"), null);
    assert.equal(fromProvider("Paris, France", "Paris, France"), null);
    assert.equal(fromProvider("West End", "Canada", "Canada"), null);
    assert.equal(fromProvider("City Hall", "London, London, United Kingdom"), "London");
});

test("omits missing, untrusted, conflicting or address-shaped locality hints", () => {
    assert.equal(fromProvider("CN Tower", null, "Canada"), null);
    assert.equal(placeLocality({ name: "CN Tower", subtitle: "Toronto, Ontario, Canada" }), null);
    assert.equal(fromProvider("CN Tower", "Toronto, Ontario, Canada", "United States"), null);
    assert.equal(fromProvider("CN Tower", "Toronto, ON M5V 3L9, United States"), null);
    assert.equal(fromProvider("CN Tower", "247 Queen St W, Ontario, Canada"), null);
    assert.equal(fromProvider("CN Tower", "Queen St, Ontario, Canada"), null);
    assert.equal(fromProvider("CN Tower", "A landmark surrounded by trees, Canada"), null);
    assert.equal(fromProvider("CN Tower", "Waterfront landmark with skyline views"), null);
});
