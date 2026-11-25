import { getBaseUrl } from "@/lib/request/request-config";
import { runSingleRefreshToken } from "@/lib/request/request";
import { getAccessToken, getSessionVersion, invalidateAccessToken } from "@/lib/session/access-token";

type StreamStatus = "connecting" | "connected" | "reconnecting";
const sessionFailures = new Set(["AUTH_TOKEN_INVALID", "AUTH_SESSION_EXPIRED", "AUTH_ACCOUNT_DISABLED", "AUTH_EMAIL_VERIFICATION_REQUIRED", "AUTH_ACCOUNT_NOT_ACTIVE"]);
type Subscription = { controller: AbortController | null; start: () => void };
const subscriptions = new Set<Subscription>();
let streamPaused = false;

export function stopConversationStreams() {
    streamPaused = true;
    for (const subscription of subscriptions) subscription.controller?.abort();
}

export function resumeConversationStreams() {
    streamPaused = false;
    for (const subscription of subscriptions) subscription.start();
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise(resolve => {
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
        };
        const timer = setTimeout(finish, ms);
        if (signal.aborted) finish();
        else signal.addEventListener("abort", finish, { once: true });
    });
}

async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (name: string) => void) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) return;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() ?? "";
            for (const frame of frames) {
                const event = frame.split(/\r?\n/).find(line => line.startsWith("event:"));
                if (event) onEvent(event.slice(6).trim());
            }
            if (buffer.length > 4096) throw new Error("Invalid conversation event.");
        }
    } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
}

export function subscribeToConversationEvents(onChange: () => void, onStatus: (status: StreamStatus) => void) {
    const version = getSessionVersion();
    const subscription: Subscription = {
        controller: null,
        start() {
            if (streamPaused || (subscription.controller && !subscription.controller.signal.aborted) || version !== getSessionVersion()) return;
            const controller = new AbortController();
            subscription.controller = controller;
            void connect(controller.signal).finally(() => {
                if (subscription.controller === controller) subscription.controller = null;
            });
        },
    };

    async function connect(signal: AbortSignal) {
        let retry = 0;
        let hasConnected = false;
        let refreshed = false;
        while (!signal.aborted && version === getSessionVersion()) {
            onStatus(hasConnected || retry ? "reconnecting" : "connecting");
            try {
                const accessToken = getAccessToken();
                if (!accessToken) return;
                const base = getBaseUrl().replace(/\/+$/, "");
                const response = await fetch(base + "/api/conversations/events", {
                    headers: { Authorization: "Bearer " + accessToken, Accept: "text/event-stream" },
                    credentials: "include",
                    cache: "no-store",
                    signal,
                });
                if (signal.aborted || version !== getSessionVersion()) return;
                if (response.status === 401 || response.status === 403) {
                    const failure = await response.json().catch(() => null) as { code?: string; message?: string } | null;
                    if (failure?.code === "AUTH_TOKEN_EXPIRED" && !refreshed) {
                        refreshed = true;
                        if (accessToken === getAccessToken()) {
                            try { await runSingleRefreshToken(); }
                            catch (error) { refreshed = false; throw error; }
                        }
                        continue;
                    }
                    if (failure?.code && (sessionFailures.has(failure.code) || failure.code === "AUTH_TOKEN_EXPIRED")) {
                        if (version === getSessionVersion() && accessToken === getAccessToken()) {
                            invalidateAccessToken({ code: failure.code, message: failure.message ?? "Please sign in again." });
                        }
                        return;
                    }
                }
                if (!response.ok || !response.body || !response.headers.get("Content-Type")?.startsWith("text/event-stream")) {
                    await response.body?.cancel();
                    throw new Error("Could not connect to conversation updates.");
                }
                await readEvents(response.body, name => {
                    if (signal.aborted || version !== getSessionVersion()) return;
                    if (name === "ready") {
                        retry = 0;
                        refreshed = false;
                        hasConnected = true;
                        onStatus("connected");
                        onChange();
                    } else if (name === "inbox-changed") {
                        onChange();
                    }
                });
            } catch {
                if (signal.aborted || version !== getSessionVersion()) return;
            }
            await wait(Math.min(8000, 450 * 2 ** Math.min(retry++, 5)) + Math.random() * 200, signal);
        }
    }

    subscriptions.add(subscription);
    subscription.start();
    return () => {
        subscriptions.delete(subscription);
        subscription.controller?.abort();
    };
}
