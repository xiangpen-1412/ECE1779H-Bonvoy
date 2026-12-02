"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CommonsPhoto } from "./hero-photo";
import { travelApi } from "./travel-api";

export function useDestinationPhoto(id: string | undefined, localCover: string | null) {
    const [failed, setFailed] = useState<string | null>(null);
    const [decoded, setDecoded] = useState<string | null>(null);
    const { data } = useQuery({
        queryKey: ["destination-photo", id],
        queryFn: ({ signal }) => travelApi.destinationPhoto(id!, signal),
        enabled: Boolean(id && !localCover),
        staleTime: query => query.state.data ? 30 * 60_000 : 60_000,
        retry: false,
    });
    const candidate = data && !localCover && failed !== data.src ? data : null;
    const commons = candidate ? {
        src: candidate.src,
        decoded: decoded === candidate.src,
        onDecoded: () => setDecoded(candidate.src),
        onError: () => setFailed(candidate.src),
    } : undefined;
    return { online: commons?.decoded ? candidate : null, src: localCover, commons };
}

export type DestinationPhotoCandidate = NonNullable<ReturnType<typeof useDestinationPhoto>["commons"]>;

export function DestinationPhotoCredit({ photo }: { photo: CommonsPhoto | null }) {
    if (!photo) return null;
    const { author, title, source, license, licenseUrl } = photo.credit;
    return <small className="destination-photo-credit">
        <a href={source} referrerPolicy="no-referrer" title={title} aria-label={title + " by " + author + " on Wikimedia Commons"}>Photo by {author}</a>
        {" · "}
        <a href={licenseUrl} referrerPolicy="no-referrer">{license}</a>
    </small>;
}
