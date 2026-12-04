"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { travelApi, type DestinationImage } from "./travel-api";
import { useAuth } from "@/component/auth/auth-provider";

export function useVisiblePlacePhoto<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        if (visible || !ref.current) return;
        if (typeof IntersectionObserver === "undefined") {
            const fallback = window.setTimeout(() => setVisible(true), 0);
            return () => window.clearTimeout(fallback);
        }
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        }, { rootMargin: "160px 0px" });
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [visible]);
    return { ref, visible };
}

export function useDestinationCover(id: string | undefined, localCover: string | null, discoverPhoto = true) {
    const { me, status } = useAuth();
    const [failed, setFailed] = useState<string | null>(null);
    const preview = useQuery({
        queryKey: ["account", me?.user.id ?? null, "destination-preview", id],
        queryFn: ({ signal }) => travelApi.destinationPreview(id!, signal),
        enabled: Boolean(id && status === "authenticated"),
        staleTime: 60_000,
        refetchInterval: query => query.state.data && !query.state.error
            ? Math.max(15_000, new Date(query.state.data.expiresAt).getTime() - Date.now() - 30_000) : false,
        refetchIntervalInBackground: false,
        retry: false,
    });
    const selected = preview.data && !preview.isError && preview.data.url !== failed
        ? preview.data : null;
    const fallback = useDestinationPhoto(discoverPhoto && preview.isFetched && !selected ? id : undefined, localCover);
    return {
        src: selected?.url ?? fallback.src,
        commons: selected ? undefined : fallback.commons,
        online: selected ? null : fallback.online,
        onError: selected ? () => setFailed(selected.url) : undefined,
    };
}

export function useDestinationPhoto(id: string | undefined, localCover: string | null) {
    return usePlacePhotoSource("destination", id, localCover);
}

export function useMapPlacePhoto(id: string | undefined) {
    return usePlacePhotoSource("map-place", id, null);
}

function usePlacePhotoSource(kind: "destination" | "map-place", id: string | undefined, localCover: string | null) {
    const [failed, setFailed] = useState<string[]>([]);
    const [decoded, setDecoded] = useState<string | null>(null);
    const { data } = useQuery({
        queryKey: ["place-photo", kind, id],
        queryFn: ({ signal }) => (kind === "destination" ? travelApi.destinationPhoto : travelApi.mapPlacePhoto)(id!, signal),
        enabled: Boolean(id && !localCover),
        staleTime: query => query.state.data ? 30 * 60_000 : 60_000,
        retry: false,
    });
    const candidate = !localCover ? [data, data?.fallback].find(image => image && !failed.includes(image.src)) ?? null : null;
    const commons = candidate ? {
        src: candidate.src,
        objectPosition: candidate.objectPosition,
        mapLabel: candidate.kind === "map" ? candidate.credit.title : undefined,
        decoded: decoded === candidate.src,
        onDecoded: () => setDecoded(candidate.src),
        onError: () => setFailed(previous => previous.includes(candidate.src) ? previous : [...previous, candidate.src]),
    } : undefined;
    return { online: commons?.decoded ? candidate : null, src: localCover, commons };
}

export type DestinationPhotoCandidate = NonNullable<ReturnType<typeof useDestinationPhoto>["commons"]>;

export function DestinationPhotoCredit({ photo }: { photo: DestinationImage | null }) {
    if (!photo) return null;
    const { author, title, source, license, licenseUrl } = photo.credit;
    return <small className="destination-photo-credit">
        <a href={source} referrerPolicy="no-referrer" title={title} aria-label={title + " by " + author}>
            {photo.kind === "map" ? "Location map · " : "Photo by "}{author}
        </a>
        {" · "}
        <a href={licenseUrl} referrerPolicy="no-referrer">{license}</a>
        {photo.changes && <> · {photo.changes}</>}
    </small>;
}
