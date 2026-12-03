import assert from "node:assert/strict";
import test from "node:test";
import { buildDestinationTaste } from "../src/modules/taste/services/destination-match.ts";
import { buildTaste } from "../src/modules/taste/services/match.ts";

const liked = { id: "past", tags: ["hiking"], country: "Canada", value: 1 };
const candidate = { id: "new", tags: ["hiking"], country: "Greece", summary: "Local guides offer rock climbing." };

test("explicit bilingual interests earn at most three points with matching guide evidence", () => {
    for (const [interests, summary] of [
        [["攀岩", "hiking"], candidate.summary],
        [["I enjoy rock climbing"], "本地向导提供攀岩课程。"],
        [["hiking", "我特别喜欢温泉"], "The village has thermal springs."],
        [["极光"], "冬季晴夜有机会在当地看到极光。游客中心另有山地植物照片。"],
    ]) {
        const destination = { ...candidate, summary };
        const native = buildTaste(interests, [liked])(destination);
        const match = buildDestinationTaste(interests, [liked])(destination);
        assert.equal(match.score, native.score + 3);
        assert.equal(match.confidence, native.confidence);
    }
});

test("unsupported preferences or explicit exclusions retain the full original profile", () => {
    for (const [interest, summary] of [
        ["only wheelchair-accessible walks", "Access is by stairs only. Local guides offer rock climbing."],
        ["only wheelchair-accessible walks", "A ramp gives wheelchair access. Local guides offer rock climbing."],
        ["只能走轮椅可达路线", candidate.summary],
        ["avoid rock climbing", candidate.summary],
        ["不想去有楼梯的地方", candidate.summary],
        ["rock climbing in Iceland", candidate.summary],
        ["rock climbing and walking by the coast", candidate.summary],
        ["ancient water-management ruins", candidate.summary],
    ]) {
        const interests = [interest, "攀岩"];
        const destination = { ...candidate, summary };
        assert.deepEqual(buildDestinationTaste(interests, [liked])(destination), buildTaste(interests, [liked])(destination));
    }
});

test("generic and conflicting descriptions do not count as proof", () => {
    for (const [interest, summary] of [
        ["rock climbing", null],
        ["rock climbing", "The ridge has hiking trails and steep rocks."],
        ["rock climbing", "Rock climbing is prohibited."],
        ["rock climbing", "Rock climbing routes. The routes are closed."],
        ["攀岩", "这条攀岩路线暂停开放。"],
        ["whale watching", "If the tours resume, we may offer whale watching."],
        ["whale watching", "Whale watching may return on a future itinerary."],
        ["rock climbing", "Visitors discuss whether rock climbing could return in future."],
        ["rock climbing", "The park has applied to reopen rock climbing after restoration."],
        ["rock climbing", "The cliff could support rock climbing after a review."],
        ["rock climbing", "The centre shows videos of rock climbing routes."],
        ["观鲸", "这里的博物馆播放观鲸视频。"],
        ["温泉", "這裡可能開放溫泉體驗。"],
        ["极光", "这里有南极光观测。"],
        ["北极光", "An exhibition features photographs of northern lights in Iceland."],
        ["北极光", "这里的游客中心展示北欧极光的照片，但行程只介绍地热。"],
        ["northern lights", "Northern lights. These are photos from the visitor center."],
        ["sakura", "Sakura City is known for historic buildings."],
        ["历史遗址", "The town preserves Roman baths."],
        ["高棉寺庙", "The museum has a Khmer archive. The complex includes a modern temple."],
    ]) {
        const destination = { ...candidate, summary };
        assert.deepEqual(buildDestinationTaste([interest], [liked])(destination), buildTaste([interest], [liked])(destination));
    }
});

test("grounded specific interests distinguish Roman heritage and Khmer temples", () => {
    const bath = { ...candidate, id: "roman", summary: "Roman baths and thermal springs sit within the city." };
    const angkor = { ...candidate, id: "khmer", summary: "Forests surround archaeological remains from several successive Khmer capitals. The complex includes the temple of Angkor Wat." };
    for (const [interest, target, other] of [["Roman heritage", bath, angkor], ["罗马遗产", bath, angkor], ["Khmer temples", angkor, bath], ["高棉寺庙", angkor, bath]]) {
        const interests = [interest, "archaeological ruins", "history"];
        const native = buildTaste(interests, [liked]);
        const match = buildDestinationTaste(interests, [liked]);
        assert.equal(native(target).score, native(other).score);
        assert.equal(match(target).score, native(target).score + 3);
        assert.deepEqual(match(other), native(other));
    }
});

test("cold start, prior dislikes, direct reviews, and an already-counted interest use the original match", () => {
    for (const [interests, history, destination] of [
        [["rock climbing"], [], candidate],
        [[], [liked], candidate],
        [["rock climbing"], [liked, { id: "unrelated", tags: ["culture"], value: -1 }], candidate],
        [["rock climbing"], [liked, { id: candidate.id, tags: candidate.tags, value: 0 }], candidate],
        [["rock climbing"], [liked], { ...candidate, tags: ["hiking", "rock climbing"] }],
    ]) {
        assert.deepEqual(buildDestinationTaste(interests, history)(destination), buildTaste(interests, history)(destination));
    }
});

test("the original rule remains available through the kill switch and the ceiling is 100", () => {
    const history = Array.from({ length: 15 }, (_, i) => ({ ...liked, id: `past-${i}`, value: 1.075 }));
    const interests = ["rock climbing"];
    const native = buildTaste(interests, history)(candidate);
    assert.equal(native.score, 99);
    assert.equal(buildDestinationTaste(interests, history)(candidate).score, 100);

    const prior = process.env.BONVOY_DESTINATION_TASTE_BONUS;
    try {
        process.env.BONVOY_DESTINATION_TASTE_BONUS = "false";
        assert.deepEqual(buildDestinationTaste(interests, history)(candidate), native);
    } finally {
        if (prior === undefined) delete process.env.BONVOY_DESTINATION_TASTE_BONUS;
        else process.env.BONVOY_DESTINATION_TASTE_BONUS = prior;
    }
});
