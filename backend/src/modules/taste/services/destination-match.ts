import { buildTaste, features, normalizeFeature, type TasteSignal } from "./match.js";

type Topic = {
    label: string;
    interests: readonly string[];
    proof: RegExp;
    scopedProof?: (statements: readonly string[]) => boolean;
};

const topics: readonly Topic[] = [
    { label: "rock climbing", interests: ["rock climbing", "攀岩"], proof: /\brock climbing\b|攀岩/u },
    { label: "whale watching", interests: ["whale watching", "观鲸", "觀鯨", "赏鲸", "賞鯨"], proof: /\bwhale watching\b|觀鯨|观鲸|賞鯨|赏鲸/u },
    { label: "snorkeling", interests: ["snorkeling", "snorkelling", "浮潜", "浮潛"], proof: /\bsnorkell?ing\b|浮[潜潛]/u },
    { label: "hot springs", interests: ["hot spring", "hot springs", "onsen", "温泉", "溫泉"], proof: /\b(?:hot springs?|thermal springs?|onsen)\b|[温溫]泉/u },
    { label: "cherry blossoms", interests: ["cherry blossom", "cherry blossoms", "hanami", "sakura", "赏樱", "賞櫻", "樱花", "櫻花"], proof: /\b(?:cherry blossoms?|hanami)\b|[樱櫻]花|赏樱|賞櫻/u },
    { label: "the northern lights", interests: ["northern lights", "aurora borealis", "北极光", "北極光", "极光", "極光"], proof: /\b(?:northern lights|aurora borealis)\b|北?[极極]光/u },
    {
        label: "Roman heritage",
        interests: ["roman heritage", "ancient roman heritage", "罗马遗产", "羅馬遺產", "古罗马遗产", "古羅馬遺產"],
        proof: /\broman (?:baths?|amphitheat(?:er|re)s?|villas?|ruins|forts?)\b|(?:古罗马|古羅馬|罗马|羅馬)(?:时期的|時期的|的)?(?:浴场|浴場|遗址|遺址|竞技场|競技場|堡垒|堡壘)/u,
    },
    {
        label: "Khmer temples",
        interests: ["khmer temple", "khmer temples", "高棉寺庙", "高棉寺廟", "高棉神庙", "高棉神廟"],
        proof: /\bkhmer (?:stone )?temples?\b|\btemples? (?:dating to|built during) the khmer (?:period|era|dynasty)\b|高棉(?:时期的|時期的|王朝的|的)?(?:寺庙|寺廟|神庙|神廟)/u,
        scopedProof: hasTempleInKhmerComplex,
    },
];

const baseInterests = new Set([
    "city", "coast", "culture", "food", "hiking", "history", "mountains", "nature",
    "historic sites", "historical sites", "archaeological sites", "archaeological ruins",
    "城市", "海岸", "文化", "美食", "徒步", "历史", "歷史", "山脉", "山脈", "自然", "历史遗址", "歷史遺址", "考古遗址", "考古遺址",
]);

const topicByInterest = new Map<string, Topic>(topics.flatMap(topic => topic.interests.map(interest => [interest, topic])));
const affirmativePrefix = /^(?:i (?:really )?(?:like|love|enjoy) |interested in |(?:我)?(?:很|特别|特別)?(?:喜欢|喜歡|爱好|愛好) *)/u;
const unavailable = /\b(?:no|not|never|without|avoid|if|unless|cannot|closed|unavailable|prohibit\w*|forbidden|banned|restricted|suspended|discourag\w*|shut down|used to|unlike|instead|rather than|off limits)\b|n['’]t\b|禁止|嚴禁|严禁|沒有|没有|不[允准能會会]|不提供|不[適适]合|不得|暫停|暂停|關閉|关闭|無法|无法|如果|僅限|仅限/u;
const speculative = /\b(?:planned|proposed|pending|tentative|upcoming|envisioned|future|next (?:year|season)|might|could|would|(?:may|will) (?:return|resume|become|offer|open|reopen|support|allow|provide|host|be introduced)|whether|appl(?:ies|ied|ying) to|seek(?:s|ing)? (?:approval|permission)|await(?:s|ing)? (?:approval|permission)|subject to (?:approval|permission)|under (?:review|consideration)|after (?:a )?(?:review|approval)|plans? to|hopes? to)\b|有望|將來|将来|未來|未来|明年|規[劃划]|规[划劃]|計畫|计划|擬[恢開]|拟[恢开]|申請|申请|預計|预计|預定|预定|考[慮虑]|可能(?:開放|开放|恢復|恢复|提供)/u;
const indirect = /\b(?:elsewhere|nearby|neighbou?ring|replicas?|reconstructions?|simulations?|exhibitions?|footage|day trips? to|displays?|depicts?)\b|\b(?:models?|photos?|pictures?|photographs?|films?|videos?|clips?|recordings?|documentaries|illustrations?|paintings?|images?|posters?|brochures?|books?) (?:of|about|showing|depicting)\b|\b(?:are|is|were) (?:only )?(?:photos?|pictures?|models?|recordings?|videos?|illustrations?)\b|模型|複製品|复制品|紀錄片|纪录片|相片|照片|圖片|图片|圖像|图像|影像|影片|视频|視頻|短片|錄像|录像|海報|海报|畫作|画作|投影|展[示出覽览]|攝影作品|摄影作品|附近|南[极極]光/u;
const refersToPrior = /^(?:(?:it|they|this|these|those|the activity)\b|(?:这|這|该|該)[项項些个個])/u;
const scopedKhmerSite = /\b(?:preserves|surrounds?|contains) (?:the )?(?:archaeological )?(?:remains|ruins) (?:of|from) (?:several successive |successive |the )?khmer (?:capitals?|cities)\b/u;
const scopedTemple = /^(?:the|this) (?:complex|site) (?:includes|contains|preserves) (?:the |an? )?temples?\b/u;

type Candidate = Parameters<ReturnType<typeof buildTaste>>[0] & { summary?: string | null };

function hasTempleInKhmerComplex(statements: readonly string[]) {
    // Link an explicitly identified complex to a temple it contains. Mere proximity is insufficient.
    return statements.some((statement, index) => {
        const next = statements[index + 1] ?? "";
        return scopedKhmerSite.test(statement) && scopedTemple.test(next) && !indirect.test(statement) && !indirect.test(next);
    });
}

function hasTopicProof(topic: Topic, statements: string[]) {
    const mentions = statements.flatMap((statement, index) => topic.proof.test(statement) ? [index] : []);
    if (!mentions.length) return topic.scopedProof?.(statements) ?? false;

    return mentions.every(index => {
        const next = statements[index + 1] ?? "";
        return !indirect.test(statements[index]) && !(refersToPrior.test(next) && indirect.test(next));
    });
}

export function buildDestinationTaste(interests: string[], signals: TasteSignal[]) {
    const baseline = buildTaste(interests, signals);
    if (process.env.BONVOY_DESTINATION_TASTE_BONUS === "false" || !interests.length || interests.length > 50 ||
        signals.length > 200 || signals.some(signal => signal.value < 0)) return baseline;

    const wanted = new Set<Topic>();
    const literalInterests = new Set(features(interests));
    for (const interest of literalInterests) {
        const preference = interest.replace(affirmativePrefix, "");
        if (baseInterests.has(preference)) continue;
        const topic = topicByInterest.get(preference);
        // Unknown text can carry a restriction or an exclusion the catalog cannot verify.
        if (!topic) return baseline;
        wanted.add(topic);
    }
    if (!wanted.size) return baseline;

    const reviewed = new Set(signals.map(signal => signal.id));
    const declaredTopics = [...wanted];
    return (candidate: Candidate) => {
        const match = baseline(candidate);
        if (match.score === null || match.score <= 50 || match.score >= 100 || reviewed.has(candidate.id) || !candidate.summary) return match;

        const text = candidate.summary.normalize("NFKC").toLowerCase();
        if (unavailable.test(text) || speculative.test(text)) return match;
        const statements = text.split(/[.!?;。！？；\n]+/u).map(statement => statement.trim()).filter(Boolean);
        const alreadyCounted = new Set(features(candidate.tags).filter(tag => literalInterests.has(tag)));
        const topic = declaredTopics.find(topic => !topic.interests.some(alias => alreadyCounted.has(alias)) && hasTopicProof(topic, statements));
        if (!topic) return match;
        return {
            ...match,
            score: Math.min(100, match.score + 3),
            reasons: [...match.reasons, `The destination guide mentions ${topic.label}, one of your interests.`],
        };
    };
}
