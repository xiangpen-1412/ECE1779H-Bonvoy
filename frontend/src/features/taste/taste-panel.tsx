"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { describeFailure } from "@/features/travel/travel-api";
import { FailureNotice } from "@/features/travel/travel-ui";
import { matchTone, ratings } from "./match-badge";
import { tasteApi, tasteKey, type TasteItem, type TasteRating } from "./taste-api";
import { TasteComparison } from "./taste-comparison";
import { comparisonQueryOptions, useTasteItem } from "./taste-queries";
import styles from "./taste.module.css";

export function DestinationTaste({ viewerId, id }: { viewerId: string; id: string }) {
    const result = useTasteItem(viewerId, "destination", id);
    if (result.isPending) return <p className={styles.inlineStatus} role="status">Checking your match…</p>;
    if (result.isError) return <FailureNotice retry={() => void result.refetch()}>Your match couldn’t be loaded.</FailureNotice>;
    return result.data && <TastePanel viewerId={viewerId} item={result.data} />;
}

const matchLabels = { high: "Likely to enjoy it", medium: "Could go either way", low: "Low match for you" };
const confidenceLabels = { none: null, low: "Early estimate", medium: "Some evidence", high: "Strong evidence" };

export function TastePanel({ viewerId, item }: { viewerId: string; item: TasteItem }) {
    const cache = useQueryClient();
    const [comparison, setComparison] = useState<"closed" | "open" | "saved">("closed");
    const mutation = useMutation({
        mutationFn: (rating: TasteRating | null) => tasteApi.rate(item.kind, item.id, rating),
        onSuccess: async (updated) => {
            cache.setQueryData([...tasteKey(viewerId), item.kind, item.id], updated);
            setComparison("closed");
            await cache.invalidateQueries({ queryKey: tasteKey(viewerId) });
            if (updated.rating !== null) {
                const suggestion = await cache.fetchQuery(comparisonQueryOptions(viewerId, item.kind, item.id)).catch(() => null);
                if (suggestion?.candidate) setComparison("open");
            }
        },
    });
    const { match, rating } = item;
    const score = rating === null ? match.score : null;
    const tone = score === null ? "neutral" : matchTone(score);
    const currentRating = ratings.find(option => option.value === rating);
    const RatingIcon = currentRating?.icon ?? Sparkles;

    return <section className={styles.panel} aria-label="Your taste match">
        <div className={styles.matchIntro}>
            <span className={styles.meter} data-tone={tone} style={score === null ? undefined : { "--match-score": score + "%" } as CSSProperties} aria-hidden="true">
                <span>{score === null ? <RatingIcon size={28} strokeWidth={1.5} /> : score}</span>
            </span>
            <div className={styles.matchCopy}>
                <p className="eyebrow">{currentRating ? "Your rating" : "Your taste match"}</p>
                <h2 aria-live="polite">{currentRating?.label ?? (tone === "neutral" ? "Still learning your taste" : matchLabels[tone])}</h2>
                {score !== null && <p className={styles.matchConfidence}>{score}/100 match{confidenceLabels[match.confidence] ? " · " + confidenceLabels[match.confidence] : ""}</p>}
                {!currentRating && match.reasons.length > 0 && <ul className={styles.reasons}>
                    {match.reasons.map(reason => <li key={reason}>{reason}</li>)}
                </ul>}
                {score === null && !currentRating && match.reasons.length === 0 && <p>Rate a few places you know to get a more personal match.</p>}
                {currentRating && <p>Your ratings help tailor your next recommendations.</p>}
            </div>
        </div>
        <div className={styles.ratingArea}>
            <div role="group" aria-label={"Rate " + item.name}>
                <p className={styles.ratingPrompt}>Been here? How was it?</p>
                <div className={styles.ratingOptions}>
                    {ratings.map(option => <button
                        key={option.value} className={styles.ratingButton} type="button"
                        aria-pressed={rating === option.value} aria-disabled={rating === option.value || mutation.isPending}
                        onClick={() => {
                            if (rating !== option.value && !mutation.isPending) mutation.mutate(option.value);
                        }}>
                        <option.icon size={17} aria-hidden="true" /> {option.label}
                    </button>)}
                </div>
                {rating && <div className={styles.ratingLinks}>
                    <button className={styles.removeRating} type="button" disabled={mutation.isPending} onClick={() => mutation.mutate(null)}>Remove rating</button>
                    {comparison !== "open" && <button className={styles.removeRating} type="button" disabled={mutation.isPending} onClick={() => setComparison("open")}>Compare with another place</button>}
                </div>}
            </div>
            {mutation.isPending && <p role="status" className={styles.inlineStatus}>Saving your rating…</p>}
            {mutation.isError && <p role="alert" className="field-error">{describeFailure(mutation.error, "Could not save your rating.")}</p>}
        </div>
        {rating && comparison === "open" && <TasteComparison viewerId={viewerId} item={item}
            onSkip={() => setComparison("closed")} onSave={() => setComparison("saved")} />}
        {comparison === "saved" && <p className={styles.inlineStatus} role="status">Preference saved.</p>}
        <Link className={styles.panelLink} href="/recommendations">See your recommendations <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </section>;
}
