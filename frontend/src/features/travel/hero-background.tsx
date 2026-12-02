"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Pause, Play, SkipForward } from "lucide-react";
import type { HeroPhoto, LocalHeroPhoto, OnlineHeroPhoto } from "./hero-photo";

const rotationDelay = 12_000;
const photoDeadline = 8_000;
const recentLimit = 16;
const historyKey = "bonvoy.hero-photos";
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

type Rotation = "initial" | "automatic" | "manual";
type Candidate = { photo: HeroPhoto; finish: (decoded: boolean) => void };

function recentPhotos() {
    try {
        return (sessionStorage.getItem(historyKey) ?? "").split(",")
            .filter(id => /^commons-\d{1,12}$/.test(id)).slice(0, recentLimit);
    } catch {
        return [];
    }
}

async function fetchPhotos(exclude: string[], signal: AbortSignal) {
    const params = new URLSearchParams({ exclude: exclude.join(",") });
    const controller = new AbortController();
    const abort = () => controller.abort();
    const deadline = window.setTimeout(abort, photoDeadline);
    signal.addEventListener("abort", abort, { once: true });
    try {
        const response = await fetch("/hero-photos?" + params, { signal: controller.signal });
        if (!response.ok) throw new Error("Photo metadata unavailable");
        const batch: { photos: OnlineHeroPhoto[] } = await response.json();
        return batch.photos;
    } finally {
        window.clearTimeout(deadline);
        signal.removeEventListener("abort", abort);
    }
}

export function HeroBackground({ photos }: { photos: LocalHeroPhoto[] }) {
    const [current, setCurrent] = useState<HeroPhoto | null>(null);
    const [pending, setPending] = useState<Candidate | null>(null);
    const [paused, setPaused] = useState(false);
    const [busy, setBusy] = useState(false);
    const active = useRef<{ rotation: Rotation; controller: AbortController } | null>(null);
    const queue = useRef<OnlineHeroPhoto[]>([]);
    const retryAt = useRef(0);
    const backoff = useRef(15_000);

    const rotate = useCallback(async (previous: HeroPhoto | null, rotation: Rotation) => {
        if (active.current || (previous && !navigator.onLine)) return;
        const request = { rotation, controller: new AbortController() };
        active.current = request;
        setBusy(true);
        const { signal } = request.controller;

        function showIfDecoded(photo: HeroPhoto) {
            return new Promise<boolean>(resolve => {
                if (signal.aborted) return resolve(false);
                const abort = () => finish(false);
                const deadline = window.setTimeout(abort, photoDeadline);
                function finish(decoded: boolean) {
                    window.clearTimeout(deadline);
                    signal.removeEventListener("abort", abort);
                    resolve(decoded);
                }

                signal.addEventListener("abort", abort, { once: true });
                setPending({ photo, finish });
            });
        }

        try {
            const recent = recentPhotos();
            if (navigator.onLine && Date.now() >= retryAt.current) {
                try {
                    if (!queue.current.length) {
                        const batch = await fetchPhotos(recent, signal);
                        const alternatives = batch.filter(photo => photo.id !== previous?.id);
                        const unseen = alternatives.filter(photo => !recent.includes(photo.id));
                        queue.current = unseen.length ? unseen : alternatives;
                    }

                    // An unavailable CDN image may be followed by a usable photo in the same batch.
                    for (let attempt = 0; attempt < 2; attempt++) {
                        if (signal.aborted) return;
                        if (!navigator.onLine) break;
                        const photo = queue.current.shift();
                        if (!photo) break;
                        if (!await showIfDecoded(photo)) continue;

                        setCurrent(photo);
                        backoff.current = 15_000;
                        try {
                            sessionStorage.setItem(historyKey, [photo.id, ...recent.filter(id => id !== photo.id)]
                                .slice(0, recentLimit).join(","));
                        } catch {
                            // Rotation still works when browser storage is unavailable.
                        }
                        return;
                    }
                } catch {
                    // Keep the displayed image, or use a bundled photo during the first visit.
                }
                if (signal.aborted) return;
                retryAt.current = Date.now() + backoff.current;
                backoff.current = Math.min(backoff.current * 2, 120_000);
            }

            if (!previous && !signal.aborted && photos.length) {
                const fallback = photos[Math.floor(Math.random() * photos.length)];
                if (await showIfDecoded(fallback)) setCurrent(fallback);
            }
        } finally {
            if (active.current === request) {
                active.current = null;
                setPending(null);
                setBusy(false);
            }
        }
    }, [photos]);

    useEffect(() => {
        void rotate(null, "initial");
        return () => {
            const request = active.current;
            active.current = null;
            request?.controller.abort();
        };
    }, [rotate]);

    useEffect(() => {
        const motion = window.matchMedia(reducedMotionQuery);
        let timer: number | undefined;

        function schedule() {
            window.clearTimeout(timer);
            if (paused || motion.matches || document.hidden || !navigator.onLine) {
                if (active.current?.rotation === "automatic") active.current.controller.abort();
            } else if (!busy) {
                timer = window.setTimeout(() => void rotate(current, "automatic"), rotationDelay);
            }
        }

        function online() {
            if (!current?.credit && !active.current) {
                retryAt.current = 0;
                void rotate(current, "initial");
            }
            schedule();
        }

        function offline() {
            if (current) active.current?.controller.abort();
            schedule();
        }

        function revisit(event: PageTransitionEvent) {
            if (event.persisted) void rotate(current, "initial");
        }

        schedule();
        motion.addEventListener("change", schedule);
        document.addEventListener("visibilitychange", schedule);
        window.addEventListener("online", online);
        window.addEventListener("offline", offline);
        window.addEventListener("pageshow", revisit);
        return () => {
            window.clearTimeout(timer);
            motion.removeEventListener("change", schedule);
            document.removeEventListener("visibilitychange", schedule);
            window.removeEventListener("online", online);
            window.removeEventListener("offline", offline);
            window.removeEventListener("pageshow", revisit);
        };
    }, [busy, current, paused, rotate]);

    return <>
        {[current, pending?.photo].map(photo => {
            if (!photo) return null;
            const candidate = pending?.photo === photo ? pending : null;
            return <Image key={photo.id} className={candidate ? "hero-media hero-media-pending" : "hero-media"}
                data-photo={photo.id} src={photo.src} alt="" fill sizes="100vw" loading="eager" unoptimized
                crossOrigin={photo.credit ? "anonymous" : undefined}
                referrerPolicy={photo.credit ? "no-referrer" : undefined}
                fetchPriority={current ? "auto" : "high"}
                onLoad={candidate ? event => {
                    const image = event.currentTarget;
                    void image.decode().then(() => candidate.finish(image.naturalWidth > 0), () => candidate.finish(false));
                } : undefined}
                onError={candidate ? () => candidate.finish(false) : undefined} />;
        })}
        <div className="hero-photo-controls">
            {current?.credit ? <details key={current.id} className="hero-online-credit" onFocus={() => setPaused(true)}
                onToggle={event => { if (event.currentTarget.open) setPaused(true); }}>
                <summary>Photo by {current.credit.author}</summary>
                <div>
                    <p>{current.credit.author}</p>
                    <a href={current.credit.source} referrerPolicy="no-referrer">{current.credit.title} on Wikimedia Commons</a>
                    <a href={current.credit.licenseUrl} referrerPolicy="no-referrer">{current.credit.license}</a>
                    <a href={current.credit.original} referrerPolicy="no-referrer">Original photo</a>
                </div>
            </details> : current && <Link href={"/photo-credits#" + current.id} onFocus={() => setPaused(true)}>{current.label}</Link>}
            <button className="hero-rotation hero-auto-rotation" type="button"
                aria-label={paused ? "Resume background rotation" : "Pause background rotation"}
                onClick={() => setPaused(!paused)}>
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            </button>
            <button className="hero-rotation" type="button" aria-label="Next background photo" aria-disabled={busy}
                onClick={() => void rotate(current, "manual")}>
                <SkipForward size={16} aria-hidden="true" />
            </button>
        </div>
    </>;
}
