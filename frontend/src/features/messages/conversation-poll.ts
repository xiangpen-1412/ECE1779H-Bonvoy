"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { isApiError } from "@/lib/api/api-erros";
import { getAccessToken, getSessionVersion } from "@/lib/session/access-token";

const interval = 3_000;
const maxDelay = 30_000;
const activePolls = new Set<() => void>();
let paused = false;

export function pauseConversationPolling() {
    paused = true;
    activePolls.forEach(update => update());
}

export function resumeConversationPolling() {
    paused = false;
    activePolls.forEach(update => update());
}

export function useConversationPoll(enabled: boolean, task: (signal: AbortSignal) => Promise<void>) {
    const runTask = useEffectEvent(task);
    const refreshPoll = useRef<(() => void) | null>(null);
    const [error, setError] = useState<unknown>(null);
    const refresh = useCallback(() => refreshPoll.current?.(), []);

    useEffect(() => {
        if (!enabled) return;

        const sessionVersion = getSessionVersion();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let active: AbortController | null = null;
        let refreshQueued = false;
        let failures = 0;
        const canPoll = () => !paused && !document.hidden && getAccessToken() !== null && getSessionVersion() === sessionVersion;

        function stop() {
            clearTimeout(timer);
            active?.abort();
            active = null;
            refreshQueued = false;
        }

        function refreshNow() {
            clearTimeout(timer);
            if (!canPoll()) return;
            if (active) {
                refreshQueued = true;
                return;
            }
            void poll();
        }

        async function poll() {
            const controller = new AbortController();
            active = controller;
            let retry = true;
            try {
                await runTask(controller.signal);
                controller.signal.throwIfAborted();
                failures = 0;
                setError(null);
            } catch (error) {
                if (!controller.signal.aborted) {
                    failures += 1;
                    setError(error);
                    const status = isApiError(error) ? error.status : undefined;
                    retry = status === undefined || status < 400 || status >= 500 || status === 408 || status === 429;
                }
            } finally {
                if (active === controller) {
                    active = null;
                    if (canPoll() && retry) {
                        const delay = refreshQueued && failures === 0
                            ? 0
                            : Math.min(interval * 2 ** failures, maxDelay);
                        timer = setTimeout(refreshNow, delay);
                    }
                    refreshQueued = false;
                }
            }
        }

        function updateSchedule() {
            if (canPoll()) refreshNow();
            else stop();
        }

        refreshPoll.current = refreshNow;
        document.addEventListener("visibilitychange", updateSchedule);
        activePolls.add(updateSchedule);
        if (canPoll()) timer = setTimeout(refreshNow, interval);
        return () => {
            refreshPoll.current = null;
            document.removeEventListener("visibilitychange", updateSchedule);
            activePolls.delete(updateSchedule);
            stop();
        };
    }, [enabled]);

    return { error, refresh };
}
