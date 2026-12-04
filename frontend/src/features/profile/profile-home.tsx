"use client";

import { AuthorProfile } from "@/features/travel/social-actions";
import { useViewerId } from "@/features/travel/travel-ui";

export function ProfileHome() {
    const viewerId = useViewerId();
    return viewerId ? <AuthorProfile key={viewerId} id={viewerId} /> : null;
}
