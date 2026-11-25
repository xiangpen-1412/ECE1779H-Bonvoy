export function normalizeFeature(value: string) {
    return value.normalize("NFKC").toLowerCase().trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

export function features(values: readonly string[]) {
    return [...new Set(values.map(normalizeFeature).filter(Boolean))];
}

export type TasteSignal = {
    id: string;
    tags: string[];
    value: number;
    country?: string | null;
};

type Confidence = "none" | "low" | "medium" | "high";

export type TasteMatch = {
    score: number | null;
    confidence: Confidence;
    reasons: string[];
};

export function buildTaste(interests: string[], signals: TasteSignal[]) {
    const interestTags = new Set(features(interests));
    const ratings = signals.map(signal => ({
        ...signal,
        tags: features(signal.tags),
        country: normalizeFeature(signal.country ?? ""),
    }));

    return ({ id, tags, country }: { id: string; tags: string[]; country?: string | null }): TasteMatch => {
        const candidateTags = new Set(features(tags));
        const matchingInterests = [...candidateTags].filter(tag => interestTags.has(tag));
        const candidateCountry = normalizeFeature(country ?? "");
        let weight = matchingInterests.length ? 0.55 : 0;
        let score = weight;
        let evidence = 0;
        let strongestPositive = { weight: 0, detail: "" };
        let strongestNegative = { weight: 0, detail: "" };

        for (const rating of ratings) {
            if (rating.id === id) continue;
            const shared = rating.tags.filter(tag => candidateTags.has(tag));
            const sameCountry = candidateCountry && rating.country === candidateCountry;
            if (!shared.length && !sameCountry) continue;

            // Give each past place at most one vote even if it has many matching tags.
            const similarity = shared.length
                ? shared.length / Math.sqrt(rating.tags.length * candidateTags.size)
                : 0.3;
            const detail = shared.length ? `tagged ${shared[0]}` : `in ${country}`;
            const contribution = rating.value * similarity;
            weight += similarity;
            score += contribution;
            evidence += similarity;

            if (contribution > strongestPositive.weight) {
                strongestPositive = { weight: contribution, detail };
            }
            if (-contribution > strongestNegative.weight) {
                strongestNegative = { weight: -contribution, detail };
            }
        }

        if (weight === 0) return { score: null, confidence: "none", reasons: [] };

        const reasons = [];
        if (strongestPositive.detail) reasons.push(`Your ratings favor places ${strongestPositive.detail}.`);
        if (strongestNegative.detail) reasons.push(`Your ratings lean lower for places ${strongestNegative.detail}.`);
        if (matchingInterests.length) reasons.push(`Matches your interests in ${matchingInterests.slice(0, 2).join(" and ")}.`);
        if (!reasons.length) reasons.push("You rated similar places as just okay.");

        // Shrink small samples toward the midpoint. This is a match index.
        const smoothed = Math.round(50 + 50 * score / (1.5 + weight));
        return {
            score: Math.min(100, Math.max(0, smoothed)),
            confidence: evidence >= 4 ? "high" : evidence >= 2 ? "medium" : "low",
            reasons,
        };
    };
}
