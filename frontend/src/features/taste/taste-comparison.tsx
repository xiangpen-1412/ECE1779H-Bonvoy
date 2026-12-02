"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { PlaceName } from "@/features/travel/place-name";
import { describeFailure } from "@/features/travel/travel-api";
import { tasteApi, tasteKey, type TasteItem } from "./taste-api";
import { comparisonQueryOptions } from "./taste-queries";
import styles from "./taste.module.css";

export function TasteComparison({ viewerId, item, onSkip, onSave }: {
    viewerId: string;
    item: TasteItem;
    onSkip: () => void;
    onSave: () => void;
}) {
    const cache = useQueryClient();
    const comparison = useQuery(comparisonQueryOptions(viewerId, item.kind, item.id));
    const candidate = comparison.data?.candidate;
    const preference = useMutation({
        mutationFn: ({ otherPlaceId, preferredPlaceId }: { otherPlaceId: string; preferredPlaceId: string }) =>
            tasteApi.compare(item.kind, item.id, otherPlaceId, preferredPlaceId),
        onSuccess: () => {
            onSave();
            void cache.invalidateQueries({ queryKey: tasteKey(viewerId) });
        },
    });

    return <div className={styles.comparison} role="group" aria-label="Compare two places">
        <p className={styles.comparisonTitle}><ArrowRightLeft size={16} aria-hidden="true" /> Which did you prefer?</p>
        {comparison.isPending && <p role="status">Looking for a place to compare…</p>}
        {comparison.isError && <div>
            <p role="alert">The comparison couldn’t be loaded.</p>
            <button className={styles.removeRating} type="button" onClick={() => void comparison.refetch()}>Try again</button>
        </div>}
        {comparison.isSuccess && (candidate
            ? <div className={styles.comparisonOptions}>
                {[item, candidate].map(choice => <button key={choice.id} type="button" disabled={preference.isPending}
                    onClick={() => preference.mutate({ otherPlaceId: candidate.id, preferredPlaceId: choice.id })}>
                    <strong><PlaceName place={choice} /></strong>
                    {choice.subtitle && <span>{choice.subtitle}</span>}
                </button>)}
            </div>
            : <p>Rate more {item.kind === "restaurant" ? "restaurants" : "destinations"} to get a comparison.</p>)}
        {preference.isError && <p className="field-error" role="alert">{describeFailure(preference.error, "Could not save your preference.")}</p>}
        <button type="button" className={styles.removeRating} onClick={onSkip} disabled={preference.isPending}>Skip comparison</button>
    </div>;
}
