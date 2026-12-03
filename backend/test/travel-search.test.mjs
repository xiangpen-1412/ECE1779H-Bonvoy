import assert from "node:assert/strict";
import test from "node:test";
import { matchesTravelSearch, pageTravelMatches, planTravelSearch } from "../src/modules/search/travel-search.ts";

const tromsø = { name: "Tromsø", country: "Norway", subtitle: "Tromsø, Troms, Norway" };
const rovaniemi = { name: "Rovaniemi", country: "Finland", subtitle: "Rovaniemi, Lapland, Finland" };
const kyoto = { name: "Philosopher’s Path", country: "Japan", subtitle: "Kyoto, Japan" };
const norwegianGuide = "A Northern Lights guide to Tromsø | 挪威特罗姆瑟极光指南";
const finnishGuide = "A Northern Lights guide to Rovaniemi | 芬兰罗瓦涅米极光指南";

test("bilingual topic aliases and tightly bounded typos use evidence from the matching row", () => {
    for (const q of ["Northern Lights", "极光", "Northen Light", "northren lights", "northern lihgts"]) {
        const plan = planTravelSearch(q);
        assert.ok(plan, q);
        assert.ok(matchesTravelSearch(plan, tromsø, [], norwegianGuide), q);
        assert.ok(matchesTravelSearch(plan, rovaniemi, [], finnishGuide), q);
        assert.equal(matchesTravelSearch(plan, kyoto, [], "A Kyoto street-food guide"), false, q);
    }
    for (const q of ["Sakura", "樱花", "chery blossom", "Hanami in Kyoto"]) {
        const plan = planTravelSearch(q);
        assert.ok(plan, q);
        assert.ok(matchesTravelSearch(plan, kyoto, [], "Kyoto cherry blossoms at Philosopher’s Path"), q);
        assert.equal(matchesTravelSearch(plan, kyoto, [], "Dinner at Sakura Sushi"), false, q);
    }
});

test("retains explicit geographic qualifiers without forcing a default", () => {
    for (const q of ["Northen Light, Norway", "挪威的北极光", "Tromso Northern Lights", "极光挪威"]) {
        const plan = planTravelSearch(q);
        assert.ok(plan, q);
        assert.ok(matchesTravelSearch(plan, tromsø, [], norwegianGuide), q);
        assert.equal(matchesTravelSearch(plan, rovaniemi, [], finnishGuide), false, q);
        assert.equal(matchesTravelSearch(plan, null, [], norwegianGuide), false, q);
    }
    const conflict = planTravelSearch("Northen Light, Japan");
    assert.ok(conflict);
    assert.equal(matchesTravelSearch(conflict, tromsø, [], norwegianGuide), false);
    assert.equal(matchesTravelSearch(planTravelSearch("sakura in Canada"), kyoto, [], "Cherry blossoms"), false);
});

test("ambiguous and unrelated words do not become a topic", () => {
    for (const q of ["", "North Light", "Northern Night", "Aurora", "Aurora, Ontario", "Sakura City, Hokkaido", "xyzzy", "12"]) {
        assert.equal(planTravelSearch(q), null, q);
    }
    const plan = planTravelSearch("Northen Light");
    for (const title of ["Northern Lighthouse", "No northern lights here", "Can't see northern lights here", "Northern lights are visible elsewhere", "南极光指南"]) {
        assert.equal(matchesTravelSearch(plan, tromsø, [], title), false, title);
    }
    assert.equal(matchesTravelSearch(plan, tromsø, ["northern-lights"], "No northern lights here"), false);
    assert.equal(matchesTravelSearch(plan, tromsø, ["北极光"], "南极光指南"), false);
});

test("result pagination preserves the exact order and count", () => {
    const items = ["first", "second", "third"];
    assert.deepEqual(pageTravelMatches(items, 2, 2), { items: ["third"], page: 2, pageSize: 2, total: 3 });
    assert.deepEqual(pageTravelMatches(items, 3, 2), { items: [], page: 3, pageSize: 2, total: 3 });
});
