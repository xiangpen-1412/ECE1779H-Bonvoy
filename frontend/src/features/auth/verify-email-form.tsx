"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthCard } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { isApiError } from "@/lib/api/api-erros";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";

export function VerifyEmailForm() {
    const [error, setError] = useState<unknown>(null);
    const retryToken = useRef<string | null>(null);
    const opened = useRef(false);
    const pending = useRef(false);
    const mounted = useRef(false);

    const verify = useCallback(async () => {
        const token = retryToken.current;
        if (!token || pending.current) return;
        pending.current = true;
        setError(null);
        let resultPath = "/verify-email/verified";
        try {
            await authApi.verifyEmail(token);
        } catch (cause) {
            if (!mounted.current) return;
            if (!isApiError(cause) || !["AUTH_EMAIL_VERIFICATION_INVALID", "VALIDATION_ERROR"].includes(cause.code)) {
                setError(cause);
                return;
            }
            resultPath = "/verify-email/invalid";
        } finally {
            pending.current = false;
        }
        if (!mounted.current) return;
        retryToken.current = null;
        window.location.replace(resultPath);
    }, []);

    useEffect(() => {
        mounted.current = true;
        function openLink() {
            if (opened.current || document.visibilityState !== "visible" ||
                ("prerendering" in document && document.prerendering)) return;
            opened.current = true;
            const url = new URL(window.location.href);
            const token = new URLSearchParams(url.hash.slice(1)).get("token");
            if (url.hash) {
                url.hash = "";
                window.history.replaceState(window.history.state, "", url);
            }
            if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
                retryToken.current = token;
                void verify();
            } else {
                window.location.replace("/verify-email/invalid");
            }
        }
        const frame = window.requestAnimationFrame(openLink);
        document.addEventListener("visibilitychange", openLink);
        document.addEventListener("prerenderingchange", openLink);
        return () => {
            mounted.current = false;
            window.cancelAnimationFrame(frame);
            document.removeEventListener("visibilitychange", openLink);
            document.removeEventListener("prerenderingchange", openLink);
        };
    }, [verify]);

    return (
        <AuthCard title="Verify your email">
            {error == null ? (
                <p className="lede" role="status">Verifying your email…</p>
            ) : (
                <>
                    <FormError error={error} fallback="Could not reach Bonvoy. Check your connection and try again." />
                    <button type="button" className="button button-primary" onClick={verify}>Try again</button>
                    <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
                </>
            )}
            <noscript>
                <p>Enable JavaScript and reopen the email link to finish verification in this browser.</p>
                <a href={ROUTES.login}>Back to sign in</a>
            </noscript>
        </AuthCard>
    );
}
