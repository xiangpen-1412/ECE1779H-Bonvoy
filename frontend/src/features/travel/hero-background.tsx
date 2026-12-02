"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import type { HeroPhoto, LocalHeroPhoto, OnlineHeroPhoto } from "./hero-photo";

const rotationDelay = 12_000;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function alternativeLocalPhoto(photos: LocalHeroPhoto[], currentId: string) {
    const alternatives = photos.filter(photo => photo.id !== currentId);
    return alternatives[Math.floor(Math.random() * alternatives.length)];
}

export function HeroBackground({ photos, initialIndex }: { photos: LocalHeroPhoto[]; initialIndex: number }) {
    const [current, setCurrent] = useState<HeroPhoto>(photos[initialIndex]);
    const [pending, setPending] = useState<HeroPhoto | null>(null);
    const [paused, setPaused] = useState(false);
    const queue = useRef<OnlineHeroPhoto[]>([]);
    const recent = useRef<string[]>([]);
    const refillAfter = useRef(0);
    const retryDelay = useRef(30_000);

    useEffect(() => {
        if (paused || pending !== null) return;

        const motion = window.matchMedia(reducedMotionQuery);
        let timer: number;
        let request: AbortController | undefined;
        const canRotate = () => !motion.matches && !document.hidden && navigator.onLine;

        async function chooseNext(signal: AbortSignal) {
            if (!queue.current.length && Date.now() >= refillAfter.current) {
                const fetchController = new AbortController();
                const abortFetch = () => fetchController.abort();
                signal.addEventListener("abort", abortFetch, { once: true });
                const deadline = window.setTimeout(abortFetch, 8_000);
                try {
                    const response = await fetch("/hero-photos", { signal: fetchController.signal });
                    if (!response.ok) throw new Error("Photo metadata unavailable");
                    const batch: { photos: OnlineHeroPhoto[] } = await response.json();
                    const unseen = new Set([current.id, ...recent.current]);
                    queue.current = batch.photos.filter(photo => {
                        if (unseen.has(photo.id)) return false;
                        unseen.add(photo.id);
                        return true;
                    }).slice(0, 6);
                    if (!queue.current.length) throw new Error("No new photos in this batch");
                    retryDelay.current = 30_000;
                } catch {
                    if (signal.aborted) return;
                    refillAfter.current = Date.now() + retryDelay.current;
                    retryDelay.current = Math.min(retryDelay.current * 2, 4 * 60_000);
                } finally {
                    window.clearTimeout(deadline);
                    signal.removeEventListener("abort", abortFetch);
                }
            }
            if (signal.aborted || !canRotate()) return;

            const online = queue.current.shift();
            if (online) recent.current = [...recent.current.slice(-15), online.id];
            setPending(online ?? alternativeLocalPhoto(photos, current.id));
        }

        function schedule() {
            window.clearTimeout(timer);
            request?.abort();
            if (!canRotate()) return;

            timer = window.setTimeout(() => {
                request = new AbortController();
                void chooseNext(request.signal);
            }, rotationDelay);
        }
        schedule();
        motion.addEventListener("change", schedule);
        document.addEventListener("visibilitychange", schedule);
        window.addEventListener("online", schedule);
        window.addEventListener("offline", schedule);

        return () => {
            window.clearTimeout(timer);
            request?.abort();
            motion.removeEventListener("change", schedule);
            document.removeEventListener("visibilitychange", schedule);
            window.removeEventListener("online", schedule);
            window.removeEventListener("offline", schedule);
        };
    }, [current.id, paused, pending, photos]);

    useEffect(() => {
        if (!pending) return;
        const motion = window.matchMedia(reducedMotionQuery);
        const stopIfInactive = () => {
            if (motion.matches || document.hidden || !navigator.onLine) setPending(null);
        };
        const deadline = window.setTimeout(() => setPending(null), 8_000);
        motion.addEventListener("change", stopIfInactive);
        document.addEventListener("visibilitychange", stopIfInactive);
        window.addEventListener("offline", stopIfInactive);
        return () => {
            window.clearTimeout(deadline);
            motion.removeEventListener("change", stopIfInactive);
            document.removeEventListener("visibilitychange", stopIfInactive);
            window.removeEventListener("offline", stopIfInactive);
        };
    }, [pending]);

    function showLoadedPhoto(photo: HeroPhoto) {
        if (pending?.id !== photo.id) return;
        if (!paused && !document.hidden && navigator.onLine && !window.matchMedia(reducedMotionQuery).matches) setCurrent(photo);
        setPending(null);
    }

    function pauseRotation() {
        setPaused(true);
        setPending(null);
    }

    return <>
        {(pending === null ? [current] : [current, pending]).map(image => {
            const visible = image.id === current.id;
            return <Image key={image.id} className={visible ? "hero-media" : "hero-media hero-media-pending"}
                data-photo={image.id} src={image.src} alt="" fill sizes="100vw" loading="eager"
                unoptimized={Boolean(image.credit)}
                referrerPolicy={image.credit ? "no-referrer" : undefined}
                fetchPriority={visible ? "high" : "low"}
                onLoad={visible ? undefined : () => showLoadedPhoto(image)}
                onError={visible ? undefined : () => setPending(image.credit ? alternativeLocalPhoto(photos, current.id) : null)} />;
        })}
        <div className="hero-photo-controls">
            {current.credit ? <details className="hero-online-credit" onFocus={pauseRotation} onToggle={event => {
                if (event.currentTarget.open) pauseRotation();
            }}>
                <summary>Photo by {current.credit.author}</summary>
                <div>
                    <p>{current.credit.author}</p>
                    <a href={current.credit.source}>{current.credit.title} on Wikimedia Commons</a>
                    <a href={current.credit.licenseUrl}>{current.credit.license}</a>
                    <a href={current.credit.original}>Original photo</a>
                </div>
            </details> : <Link href={"/photo-credits#" + current.id} onFocus={pauseRotation}>{current.label}</Link>}
            <button className="hero-rotation" type="button"
                aria-label={paused ? "Resume background rotation" : "Pause background rotation"}
                onClick={() => {
                    setPaused(!paused);
                    setPending(null);
                }}>
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            </button>
        </div>
    </>;
}
