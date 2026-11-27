"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Brand } from "@/component/site/site-chrome";
import { AuthCard } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { ApiError, isApiError } from "@/lib/api/api-erros";
import type { ApiResponse } from "@/lib/api/api-types";
import { getBaseUrl } from "@/lib/request/request-config";
import { shouldRetryQuery } from "@/lib/query/query-retry";

async function adminRequest<T>(path: string, options: RequestInit) {
    const base = getBaseUrl().replace(/\/+$/, "");
    const response = await fetch(base + "/api/admin/" + path, { ...options, credentials: "omit", cache: "no-store" });
    const body: ApiResponse<T> = await response.json();
    if (!response.ok || !body.success) {
        throw new ApiError({ kind: "http", status: response.status, code: body.code, message: body.message });
    }
    return body.data;
}

type ReadCloud = <T>(path: "overview" | "requests", signal: AbortSignal) => Promise<T>;
const CloudRequest = createContext<ReadCloud | null>(null);

export function useCloudRequest() {
    const read = useContext(CloudRequest);
    if (!read) throw new Error("Admin sign-in required.");
    return read;
}

function SignIn({ onLogin }: { onLogin: (token: string) => void }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError(null);
        try {
            const { accessToken } = await adminRequest<{ accessToken: string }>("login", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: String(form.get("email")).trim(), password: form.get("password") }),
            });
            onLogin(accessToken);
        } catch (failure) {
            setError(failure);
        } finally {
            setBusy(false);
        }
    }
    return <AuthCard title="Administrator sign in">
        <form method="post" onSubmit={submit}>
            <label className="field">Email address<input name="email" type="email" autoComplete="username" required /></label>
            <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <FormError error={error} fallback="Could not sign in to Bonvoy Cloud. Try again." />
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in to Cloud"}</button>
        </form>
    </AuthCard>;
}

function SignedIn({ token, onExpire, children }: { token: string; onExpire: () => void; children: ReactNode }) {
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: (count, error) => shouldRetryQuery(error, count) } } }));
    async function read<T>(path: "overview" | "requests", signal: AbortSignal) {
        try {
            return await adminRequest<T>(path, { signal, headers: { Authorization: "Bearer " + token } });
        } catch (error) {
            if (isApiError(error) && error.status === 401 && !signal.aborted) onExpire();
            throw error;
        }
    }
    return <CloudRequest.Provider value={read}><QueryClientProvider client={client}>{children}</QueryClientProvider></CloudRequest.Provider>;
}

export function AdminSession({ children }: { children: ReactNode }) {
    const [token, setToken] = useState<string | null>(null);
    const pathname = usePathname();
    return <>
        <header className="site-header"><div className="shell cloud-nav">
            <div className="cloud-brand"><Brand /><span>Cloud</span></div>
            {token && <><nav aria-label="Cloud navigation">
                <Link href="/admin" aria-current={pathname === "/admin" ? "page" : undefined}>Overview</Link>
                <Link href="/admin/requests" aria-current={pathname === "/admin/requests" ? "page" : undefined}>API requests</Link>
            </nav><button type="button" className="cloud-signout" onClick={() => setToken(null)}>Sign out</button></>}
        </div></header>
        <div className="shell cloud-page">
            {token ? <SignedIn token={token} onExpire={() => setToken(null)}>{children}</SignedIn> : <SignIn onLogin={setToken} />}
        </div>
    </>;
}
