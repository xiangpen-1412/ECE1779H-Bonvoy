"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Pause, Play, SkipForward } from "lucide-react";
import type { HeroPhoto, LocalHeroPhoto, OnlineHeroPhoto } from "./hero-photo";

const rotationDelay = 12_000;
const metadataDeadline = 10_000;
const photoDeadline = 8_000;
const recentLimit = 16;
const historyKey = "bonvoy.hero-photos";
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

type Rotation = "initial" | "automatic" | "manual";
type Candidate = { photo: HeroPhoto; finish: (decoded: boolean) => void };
type Cycle = { rotation: Rotation; controller: AbortController; reveal: () => void };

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
    const deadline = window.setTimeout(abort, metadataDeadline);
    signal.addEventListener("abort", abort, { once: true });
    try {
        const response = await fetch("/hero-photos?" + params, { cache: "no-store", signal: controller.signal });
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
    const [completed, setCompleted] = useState(0);
    const active = useRef<Cycle | null>(null);
    const retryAt = useRef(0);
    const backoff = useRef(15_000);
    const shown = useRef<string[]>([]);

    const rotate = useCallback(async (previous: HeroPhoto | null, rotation: Rotation) => {
        if (active.current) {
            if (rotation === "manual" && active.current.rotation === "automatic") {
                active.current.rotation = "manual";
                active.current.reveal();
            }
            return;
        }
        if (previous && (!navigator.onLine || Date.now() < retryAt.current)) return;

        const controller = new AbortController();
        const { signal } = controller;
        let releaseReveal!: () => void;
        const revealReady = new Promise<void>(resolve => { releaseReveal = resolve; });
        let timer: number | undefined;
        const reveal = () => {
            window.clearTimeout(timer);
            setBusy(true);
            releaseReveal();
        };
        const cycle: Cycle = { controller, rotation, reveal };
        active.current = cycle;
        signal.addEventListener("abort", releaseReveal, { once: true });
        if (rotation === "automatic") timer = window.setTimeout(reveal, rotationDelay);
        else reveal();

        function decodeCandidate(photo: HeroPhoto) {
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
            const recent = [...new Set([...shown.current, ...recentPhotos()])].slice(0, recentLimit);
            if (navigator.onLine) {
                try {
                    const batch = await fetchPhotos(recent, signal);
                    const alternatives = batch.filter(photo =>
                        photo.location && photo.id !== previous?.id && !recent.includes(photo.id));
                    // A second candidate from this response is used only if the first image fails.
                    for (const photo of alternatives.slice(0, 2)) {
                        if (signal.aborted) return;
                        if (!navigator.onLine) break;
                        if (!await decodeCandidate(photo)) continue;

                        await revealReady;
                        if (signal.aborted) return;
                        if (!navigator.onLine) break;
                        setCurrent(photo);
                        shown.current = [photo.id, ...recent].slice(0, recentLimit);
                        retryAt.current = 0;
                        backoff.current = 15_000;
                        try {
                            sessionStorage.setItem(historyKey, shown.current.join(","));
                        } catch {
                            // Recent photos are still excluded within this page when storage is disabled.
                        }
                        return;
                    }
                } catch {
                    // Keep the displayed image if the provider or thumbnail is unavailable.
                }
                if (signal.aborted) return;
                retryAt.current = Date.now() + backoff.current;
                backoff.current = Math.min(backoff.current * 2, 120_000);
            }

            if (!previous && !signal.aborted && photos.length) {
                const fallback = photos[Math.floor(Math.random() * photos.length)];
                if (await decodeCandidate(fallback) && !signal.aborted) setCurrent(fallback);
            }
        } finally {
            window.clearTimeout(timer);
            signal.removeEventListener("abort", releaseReveal);
            if (active.current === cycle) {
                active.current = null;
                setPending(null);
                setBusy(false);
                setCompleted(value => value + 1);
            }
        }
    }, [photos]);

    useEffect(() => {
        void rotate(null, "initial");
        return () => {
            const cycle = active.current;
            active.current = null;
            cycle?.controller.abort();
        };
    }, [rotate]);

    useEffect(() => {
        const motion = window.matchMedia(reducedMotionQuery);
        let retry: number | undefined;

        function schedule() {
            window.clearTimeout(retry);
            if (paused || motion.matches || document.hidden || !navigator.onLine) {
                if (active.current?.rotation === "automatic") active.current.controller.abort();
                return;
            }
            if (!current || active.current) return;

            const delay = retryAt.current - Date.now();
            if (delay > 0) retry = window.setTimeout(schedule, delay);
            else void rotate(current, "automatic");
        }

        function online() {
            retryAt.current = 0;
            if (!current?.credit && !active.current) void rotate(current, "initial");
            else schedule();
        }

        function offline() {
            if (current) active.current?.controller.abort();
            schedule();
        }

        function revisit(event: PageTransitionEvent) {
            if (!event.persisted) return;
            if (active.current?.rotation === "automatic") {
                active.current.rotation = "initial";
                active.current.reveal();
            } else {
                void rotate(current, "initial");
            }
        }

        schedule();
        motion.addEventListener("change", schedule);
        document.addEventListener("visibilitychange", schedule);
        window.addEventListener("online", online);
        window.addEventListener("offline", offline);
        window.addEventListener("pageshow", revisit);
        return () => {
            window.clearTimeout(retry);
            motion.removeEventListener("change", schedule);
            document.removeEventListener("visibilitychange", schedule);
            window.removeEventListener("online", online);
            window.removeEventListener("offline", offline);
            window.removeEventListener("pageshow", revisit);
        };
    }, [completed, current, paused, rotate]);

    return <>
        {[current, pending?.photo].map(photo => {
            if (!photo) return null;
            const candidate = pending?.photo === photo ? pending : null;
            return <Image key={photo.id} className={candidate ? "hero-media hero-media-pending" : "hero-media"}
                data-photo={photo.id} src={photo.src} alt="" fill sizes="100vw" loading="eager" unoptimized
                crossOrigin={photo.credit ? "anonymous" : undefined}
                referrerPolicy={photo.credit ? "no-referrer" : undefined}
                fetchPriority={current ? "low" : "high"}
                onLoad={candidate ? event => {
                    const image = event.currentTarget;
                    void image.decode().then(() => candidate.finish(image.naturalWidth > 0), () => candidate.finish(false));
                } : undefined}
                onError={candidate ? () => candidate.finish(false) : undefined} />;
        })}
        <div className="hero-photo-controls">
            {current?.credit ? <details key={current.id} className="hero-online-credit" onFocus={() => setPaused(true)}
                onToggle={event => { if (event.currentTarget.open) setPaused(true); }}>
                <summary title={current.location}>{current.location}<span className="hero-credit-author"> · Photo by {current.credit.author}</span></summary>
                <div>
                    <p>{current.location} · Photo by {current.credit.author}</p>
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
