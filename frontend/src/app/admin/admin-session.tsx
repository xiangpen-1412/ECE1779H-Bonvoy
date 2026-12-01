"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArrowRight, Code2, Eye, EyeOff, LayoutDashboard, LogOut, ShieldCheck, Users } from "lucide-react";
import { Brand } from "@/component/site/site-chrome";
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

type AdminRequest = <T>(path: string, signal?: AbortSignal, options?: RequestInit) => Promise<T>;
const CloudRequest = createContext<AdminRequest | null>(null);

export function useCloudRequest() {
    const read = useContext(CloudRequest);
    if (!read) throw new Error("Admin sign-in required.");
    return read;
}

function SignIn({ onLogin }: { onLogin: (token: string) => void }) {
    const [busy, setBusy] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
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
    return <section className="cloud-panel cloud-login" aria-labelledby="cloud-login-title">
        <ShieldCheck className="cloud-login-icon" size={32} aria-hidden="true" />
        <h1 id="cloud-login-title">Administrator sign in</h1>
        <form method="post" onSubmit={submit} aria-busy={busy}>
            <div className="cloud-login-field">
                <label htmlFor="admin-email">Email address</label>
                <input id="admin-email" name="email" type="email" autoComplete="username" required />
            </div>
            <div className="cloud-login-field">
                <label htmlFor="admin-password">Password</label>
                <div className="cloud-password">
                    <input id="admin-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword(!showPassword)}>
                        {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                </div>
            </div>
            <FormError error={error} fallback="Could not sign in to Bonvoy Admin. Try again." />
            <button type="submit" className="button button-primary" disabled={busy}>
                {busy ? "Signing in…" : "Sign in to admin"} <ArrowRight size={16} aria-hidden="true" />
            </button>
        </form>
    </section>;
}

function SignedIn({ token, onExpire, children }: { token: string; onExpire: () => void; children: ReactNode }) {
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: (count, error) => shouldRetryQuery(error, count) } } }));
    async function request<T>(path: string, signal?: AbortSignal, options: RequestInit = {}) {
        const headers = new Headers(options.headers);
        headers.set("Authorization", "Bearer " + token);
        try {
            return await adminRequest<T>(path, { ...options, signal, headers });
        } catch (error) {
            if (isApiError(error) && error.status === 401 && !signal?.aborted) onExpire();
            throw error;
        }
    }
    return <CloudRequest.Provider value={request}><QueryClientProvider client={client}>{children}</QueryClientProvider></CloudRequest.Provider>;
}

export function AdminSession({ children }: { children: ReactNode }) {
    const [token, setToken] = useState<string | null>(null);
    const pathname = usePathname();
    return <div className="cloud-frame">
        <header className="cloud-topbar"><div className="cloud-container cloud-nav">
            <div className="cloud-brand"><Brand /><span>Admin</span></div>
            {token && <><nav aria-label="Admin navigation">
                <Link href="/admin/users" aria-current={pathname === "/admin/users" ? "page" : undefined}>
                    <Users size={16} aria-hidden="true" />Users</Link>
                <Link href="/admin/overview" aria-current={pathname === "/admin/overview" ? "page" : undefined}>
                    <LayoutDashboard size={16} aria-hidden="true" />Cloud overview</Link>
                <Link href="/admin/requests" aria-current={pathname === "/admin/requests" ? "page" : undefined}>
                    <Code2 size={17} aria-hidden="true" />API requests</Link>
            </nav><button type="button" className="cloud-signout" onClick={() => setToken(null)}>
                <LogOut size={15} aria-hidden="true" />Sign out</button></>}
        </div></header>
        <div className="cloud-container cloud-page">
            {token ? <SignedIn token={token} onExpire={() => setToken(null)}>{children}</SignedIn> : <SignIn onLogin={setToken} />}
        </div>
    </div>;
}
