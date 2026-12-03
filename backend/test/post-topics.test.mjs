import assert from "node:assert/strict";
import test from "node:test";

import { derivePostTopicKeys, POST_TOPIC_VERSION } from "../src/modules/post/post-topics.ts";

test("derives affirmative bilingual topics from the visible title or guide prose", () => {
    assert.equal(POST_TOPIC_VERSION, 1);
    const cases = [
        ["Tromsø waterfront", "We saw the northern lights above the harbor after dusk.", "northern-lights"],
        ["罗瓦涅米河岸", "北極光在河對岸的夜空中一陣一陣亮起。", "northern-lights"],
        ["Cherry blossoms along the canal", "The path leads past several small bridges.", "cherry-blossoms"],
        ["京都河边散步", "河岸的樱花沿着步道开成一排。", "cherry-blossoms"],
        ["Beneath the ridge", "The mountain trail climbs steadily to the lake above the forest.", "hiking"],
        ["A clear afternoon", "We hiked along the ridge through the woods.", "hiking"],
        ["Walking through Ueno Park", "The park's cherry blossoms line the main walking path every spring.", "cherry-blossoms"],
        ["峡谷之上", "這條徒步路線沿峽谷邊緣通往觀景台。", "hiking"],
        ["A small park by the bridge", "Maple leaves turn red along the canal in autumn.", "autumn-foliage"],
        ["秋天的步道", "這片楓葉在入秋後逐漸轉紅。", "autumn-foliage"],
    ];
    for (const [title, content, key] of cases) {
        assert.deepEqual(derivePostTopicKeys(title, content), [key], title);
    }
});

test("derives sorted unique keys from full-length text and separate matching sentences", () => {
    const lateEvidence = "The first paragraph covers the town history. ".repeat(210) +
        "\nWe saw the northern lights. The aurora borealis was green. Nearby, the hiking trail follows the river. " +
        "Locals gather under the cherry blossoms in spring. The maple leaves turn red in autumn.";
    assert.ok(lateEvidence.length > 9_000 && lateEvidence.length <= 10_000);
    assert.deepEqual(derivePostTopicKeys("Notes on an old mill", lateEvidence),
        ["autumn-foliage", "cherry-blossoms", "hiking", "northern-lights"]);
});

test("citations, formats, captions, code and quotations cannot supply a topic by themselves", () => {
    const bodies = [
        "#northern-lights #cherry-blossoms ＃徒步",
        "[Hiking trail](https://example.test/route_(ridge))",
        "![Northern lights](https://example.test/sample.jpg)",
        "[guide]: https://example.test/cherry-blossoms 'Cherry blossoms'",
        "Try https://example.test/cherry-blossoms or example.test/northern-lights",
        "“Northern lights above the harbor” is a quotation.",
        "报纸里的标题是「徒步看樱花」。",
        "'We saw the northern lights' was someone else's report.",
        "> Quoted account\nWe saw northern lights above the harbor.",
        "<blockquote>Northern lights</blockquote> <a href='https://example.test'>Hiking</a>",
        "Sample \x60hiking\x60 and \x60\x60northern lights\x60\x60",
        "~~~md\n### Northern lights\n~~~",
        "    Hiking trail description",
        "<!-- The cherry blossoms are open. -->",
        "# References\n- Northern lights of Norway\n- Cherry blossoms and hiking routes",
        "Main attractions were canals.\n资料来源：\n  北極光和櫻花指南",
        "**Photo caption:** northern lights over water.",
        "Image credit — Cherry blossoms in Kyoto",
        "Imported from: Northern Lights Guide",
        "Synthetic seed: 山間徒步記錄",
    ];
    for (const content of bodies) assert.deepEqual(derivePostTopicKeys("Day around the harbor", content), [], content);
    assert.deepEqual(derivePostTopicKeys("Wikimedia caption: northern lights", "A harbor route."), []);
});

test("negated, purely planned or off-site mentions do not confirm a topic", () => {
    const cases = [
        ["Northern lights in Norway", "We couldn't see the northern lights from the harbor."],
        ["探险记录", "我们没有看到北极光，也没有去徒步。"],
        ["Trail by the lake", "Hiking routes are closed. This mountain trail is off limits."],
        ["河边散步", "附近的徒步路線已經關閉。"],
        ["Travel plans", "We hope to see the northern lights eventually."],
        ["看海小记", "如果能看到北极光就好了。"],
        ["Hillside lodge", "If clear, we might see cherry blossoms there."],
        ["An evening in Tromsø", "We watched footage of northern lights from another location."],
        ["博物馆一日", "我们只在展品的视频中看到极光。"],
        ["Spring exhibit", "Artificial cherry blossoms are on display in a museum."],
        ["Trail information", "Where can I go hiking around the falls?"],
        ["Leaving town", "The northern lights were only visible elsewhere."],
        ["Trail updates", "Hiking may return on a future itinerary."],
        ["Trail updates", "The park has applied to reopen hiking."],
        ["Trail updates", "It could support mountain trails after review."],
        ["山间小路", "这里可能开放徒步。"],
        ["游客中心", "游客中心展示北欧极光的照片。"],
        ["Northern lights", "These are photos from a display."],
        ["At the visitor centre", "Northern lights. These are photographs from a screen."],
        ["深夜", "北極光。這些是展出的照片。"],
    ];
    for (const [title, content] of cases) assert.deepEqual(derivePostTopicKeys(title, content), [], content);
});

test("rejects misleading place names, money hikes, and decorative maple leaves", () => {
    for (const title of ["Dinner in Sakura City", "Sakura Sushi", "Northern Lighthouse", "Aurora, Ontario",
        "Hotel rates are hiking", "A hike in bus fares", "Red maple leaves on the Canadian flag", "Maple leaf emblem",
        "The red maple leaves were painted", "加拿大国旗上的枫叶"]) {
        assert.deepEqual(derivePostTopicKeys(title, "A short journal entry."), [], title);
    }
});

test("unrelated unsupported mentions do not erase independently affirmative body evidence", () => {
    assert.deepEqual(derivePostTopicKeys("Two walks in different seasons",
        "Some local hiking routes are closed, but the mountain trail above the lake is well marked. We hiked there last week.\n" +
        "\nSources:\nhttps://example.test/northern-lights\n\n## Canal walk\nWe saw cherry blossoms over the bridge."), [
        "cherry-blossoms", "hiking",
    ]);
});

test("keeps affirmed local observations and guide descriptions next to unrelated media", () => {
    const content = "We saw the northern lights outside the cabin. These are pictures of the old town. " +
        "The mountain trail leads up the slope from the river. These are recordings of street music.";
    assert.deepEqual(derivePostTopicKeys("Days around town", content), ["hiking", "northern-lights"]);
});
