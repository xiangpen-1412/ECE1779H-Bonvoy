import { Heart, Meh, Sparkles, ThumbsDown } from "lucide-react";
import type { TasteItem } from "./taste-api";
import styles from "./taste.module.css";

export const ratings = [
    { value: "liked", label: "Liked it", icon: Heart },
    { value: "okay", label: "It was okay", icon: Meh },
    { value: "disliked", label: "Didn't like it", icon: ThumbsDown },
] as const;

export function matchTone(score: number) {
    if (score >= 60) return "high";
    if (score > 40) return "medium";
    return "low";
}

export function MatchBadge({ item, showUnrated = false }: { item: TasteItem; showUnrated?: boolean }) {
    const rating = ratings.find(option => option.value === item.rating);
    if (rating) return <span className={styles.badge} data-tone={rating.value === "liked" ? "high" : rating.value === "disliked" ? "low" : "medium"}>
        <rating.icon size={14} aria-hidden="true" /> Rated · {rating.label}
    </span>;
    if (item.match.score === null) return showUnrated ? <span className={styles.badge} data-tone="neutral">
        <Sparkles size={14} aria-hidden="true" /> Still learning
    </span> : null;
    return <span className={styles.badge} data-tone={matchTone(item.match.score)}>
        <Sparkles size={14} aria-hidden="true" /> {item.match.score}/100 match
    </span>;
}
