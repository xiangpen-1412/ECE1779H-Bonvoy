"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArrowRight, Code2, Eye, EyeOff, LayoutDashboard, LogOut, ShieldCheck, Users, FileText, GitBranch, Database, Cloud, History } from "lucide-react";
import { Brand } from "@/component/site/site-chrome";
import { FormError } from "@/component/auth/form-error";
import { ApiError, isApiError } from "@/lib/api/api-erros";
import type { ApiResponse } from "@/lib/api/api-types";
import { getBaseUrl } from "@/lib/request/request-config";
import { shouldRetryQuery } from "@/lib/query/query-retry";

async function adminRequest<T>(path: string, options: RequestInit) {
    const base = getBaseUrl().replace(/\/+$/, "");
    const response = await fetch(base + "/api/admin/" + path, { ...options, credentials: "include", cache: "no-store" });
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

function SignIn({ onLogin }: { onLogin: () => void }) {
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
            await adminRequest("login", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: String(form.get("email")).trim(), password: form.get("password") }),
            });
            onLogin();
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

function SignedIn({ onExpire, children }: { onExpire: () => void; children: ReactNode }) {
    const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: (count, error) => shouldRetryQuery(error, count) } } }));
    async function request<T>(path: string, signal?: AbortSignal, options: RequestInit = {}) {
        try {
            return await adminRequest<T>(path, { ...options, signal });
        } catch (error) {
            if (isApiError(error) && (error.status === 401 || error.code === "ADMIN_ACCESS_DENIED" || error.code === "AUTH_ACCOUNT_DISABLED") && !signal?.aborted) onExpire();
            throw error;
        }
    }
    return <CloudRequest.Provider value={request}><QueryClientProvider client={client}>{children}</QueryClientProvider></CloudRequest.Provider>;
}

export function AdminSession({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<"checking" | "signedIn" | "signedOut" | "error">("checking");
    const [attempt, setAttempt] = useState(0);
    const [logoutError, setLogoutError] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        adminRequest("me", { signal: controller.signal }).then(
            () => { if (!controller.signal.aborted) setStatus("signedIn"); },
            error => {
                if (controller.signal.aborted) return;
                const denied = isApiError(error) && (error.status === 401 || error.status === 403);
                setStatus(denied ? "signedOut" : "error");
            },
        );
        return () => controller.abort();
    }, [attempt]);

    async function signOut() {
        if (loggingOut) return;
        setLoggingOut(true);
        setLogoutError(false);
        try {
            await adminRequest("logout", { method: "POST" });
        } catch (error) {
            if (!isApiError(error) || (error.status !== 401 && error.status !== 403)) {
                setLogoutError(true);
                setLoggingOut(false);
                return;
            }
        }
        setStatus("signedOut");
        setLoggingOut(false);
    }
    const pathname = usePathname();
    const navigation = [
        { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
        { href: "/admin/users", label: "Users", icon: Users },
        { href: "/admin/posts", label: "Posts", icon: FileText },
        { href: "/admin/overview", label: "Cloud overview", icon: Cloud },
        { href: "/admin/actions", label: "GitHub Actions", icon: GitBranch },
        { href: "/admin/backups", label: "Database backups", icon: Database },
        { href: "/admin/requests", label: "API requests", icon: Code2 },
        { href: "/admin/activity", label: "Activity log", icon: History },
    ];
    return <div className={"cloud-frame" + (status === "signedIn" ? " cloud-authenticated" : "")}>
        {status === "signedIn" && <aside className="cloud-sidebar">
            <div className="cloud-brand"><Brand /><span>ADMIN CONSOLE</span></div>
            <nav aria-label="Admin navigation">{navigation.map(({ href, label, icon: Icon }) =>
                <Link key={href} href={href} title={label} aria-label={label} aria-current={pathname === href ? "page" : undefined}>
                    <Icon size={18} aria-hidden="true" /><span>{label}</span>
                </Link>)}
            </nav>
            <div className="cloud-sidebar-bottom"><span className="cloud-admin-label"><ShieldCheck size={16} aria-hidden="true" />Administrator</span>
                <button type="button" className="cloud-signout" disabled={loggingOut} onClick={signOut} title="Sign out" aria-label="Sign out">
                    <LogOut size={17} aria-hidden="true" /><span>{loggingOut ? "Signing out…" : "Sign out"}</span>
                </button>
            </div>
        </aside>}
        <div className="cloud-container cloud-page">
            {logoutError && status === "signedIn" && <p role="alert">Could not sign out. Please try again.</p>}
            {status === "checking" && <p role="status">Checking administrator session…</p>}
            {status === "error" && <p role="alert">Could not check your session. <button onClick={() => {
                setStatus("checking");
                setAttempt(attempt + 1);
            }}>Retry</button></p>}
            {status === "signedIn" && <SignedIn onExpire={() => setStatus("signedOut")}>{children}</SignedIn>}
            {status === "signedOut" && <SignIn onLogin={() => { setLogoutError(false); setStatus("signedIn"); }} />}
        </div>
    </div>;
}
