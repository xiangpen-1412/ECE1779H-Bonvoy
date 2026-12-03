import assert from "node:assert/strict";
import test from "node:test";
import {
    matchesTravelSearch, matchesTravelSupplement, pageTravelMatches, planTravelSearch, planTravelSupplement,
    suggestTravelQuery, supplementTravelPage, travelSearchCandidateLimit, travelSupplementEvidence,
} from "../src/modules/search/travel-search.ts";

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

test("supplements use locality, bounded story descriptions, plurals and only supported topic evidence", () => {
    const match = (q, title, summary = "", tags = [], kind = "destination") => {
        return matchesTravelSupplement(planTravelSupplement(q), kyoto, tags, title, summary, kind);
    };
    assert.equal(match("river walks", "Riverside", "A river walk along the banks."), false);
    assert.ok(match("river trails", "Riverside", "A river-trail along the banks."));
    assert.ok(match("Kyoto", "Philosopher’s Path"));
    assert.equal(match("Kyoto", "No local evidence", "", [], "story"), false);
    assert.ok(match("hiking", "Mountain footpath", "", ["hiking"]));
    assert.ok(match("hiking", "Mountain footpath", "", ["Hiking"]));
    assert.ok(travelSupplementEvidence(planTravelSupplement("hiking")).tags.includes("Hiking"));
    assert.ok(match("徒步", "Ridge loop", "Follow the mountain trail."));
    assert.equal(match("hiking", "Ridge loop", "No mountain trails here.", ["hiking"]), false);
    for (const closed of ["The hiking trails are closed.", "Closed to hikers.", "Hiking is planned next year.", "徒步路线关闭。", "暂停徒步。",
        "This mountain trail is off limits.", "A mountain trail replica is on display."]) {
        assert.equal(match("hiking", "Ridge loop", closed, ["hiking"]), false, closed);
    }
    assert.equal(match("Sakura", "Museum displays footage of cherry blossoms abroad", "", [], "story"), false);
    assert.ok(match("maple leaves", "Autumn on the river", "Maple leaves turn red in autumn."));
    assert.ok(match("枫叶", "Autumn on the river", "The park has fall foliage."));
    assert.equal(match("maple leaves", "City park", "Summer lawns and green trees."), false);
    assert.equal(match("maple leaves", "Canada flag history", "The maple leaf is a symbol.", [], "story"), false);
    assert.ok(match("maple leaves", "Autumn on the river", "Visitors see autumn foliage.", [], "story"));
    assert.equal(match("maple leaves", "Autumn on the river", "Background. ".repeat(50) + "Autumn foliage.", [], "story"), false);
    assert.equal(match("maple leaves in Norway", "Autumn on the river", "Visitors see red maple leaves."), false);
});

test("typo suggestion preserves exact query and leaves its place results untouched", () => {
    assert.equal(suggestTravelQuery(" SAKULA "), "Sakura");
    assert.equal(planTravelSearch("sakula"), null);
    for (const query of ["sakura", "sakula Nigeria", "Sakula, Nigeria", "Sakula City", "Northern Night", "northen light", "Aulora", "xyzzy"]) {
        assert.equal(suggestTravelQuery(query), undefined, query);
    }
    assert.equal(planTravelSupplement("Sakula, Nigeria"), null);
    assert.equal(planTravelSupplement("keywords in unknown region"), null);
    assert.equal(planTravelSupplement("the"), null);
    assert.deepEqual(travelSupplementEvidence(planTravelSupplement("new york")).terms, ["york"]);
});

test("long lexicon typo requires one edit in the final descriptive token and full corrected phrase", () => {
    const match = (query, title) => matchesTravelSupplement(planTravelSupplement(query), kyoto, [], title, "", "destination");
    assert.equal(match("history musuems", "History Museums Walking Tour"), true);
    assert.equal(match("river brdiges", "River Bridges and Accessible Routes"), true);
    assert.equal(match("river brdiges", "Coastal Bridges in Norway"), false);
    assert.equal(match("river brdiges", "River walks with bridges"), false);
    assert.equal(match("rivre brdiges", "River Bridges and Accessible Routes"), false);
    assert.equal(match("history musxums", "History Museums Walking Tour"), false);
    assert.equal(match("musuems", "History Museums Walking Tour"), false);
    assert.equal(planTravelSupplement("history musuems in Norway"), null);
});

test("native prefix and totals survive pages across the union boundary and full scans", async () => {
    const native = ["native-c", "dupe-a", "native-b"].map(id => ({ id }));
    const candidates = [{ id: "dupe-a" }, ...Array.from({ length: 212 }, (_, index) => ({ id: `supplement-${index}` }))];
    const listing = {
        append: true,
        candidates: async cursor => {
            const start = cursor ? candidates.findIndex(item => item.id === cursor) + 1 : 0;
            return candidates.slice(start, start + travelSearchCandidateLimit);
        },
        nativeIds: async ids => native.filter(row => ids.includes(row.id)),
        matches: row => row.id !== "supplement-200",
    };
    for (const [page, expected] of [
        [1, ["native-c", "dupe-a"]], [2, ["native-b", "supplement-0"]], [3, ["supplement-1", "supplement-2"]],
        [102, ["supplement-199", "supplement-201"]], [108, []],
    ]) {
        const base = { items: native.slice((page - 1) * 2, page * 2), total: native.length, page, pageSize: 2 };
        const result = await supplementTravelPage(base, listing);
        assert.deepEqual(result.items.map(row => row.id), expected, String(page));
        assert.equal(result.total, 214);
    }
    const base = { items: [], total: native.length, page: 4, pageSize: 2 };
    const result = await supplementTravelPage(base, { ...listing, append: false,
        candidates: async () => { throw Error("A native hit suppresses existing typo fallback even on empty later pages"); } });
    assert.equal(result, base);
});
