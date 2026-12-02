"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useState, type FormEvent } from "react";
import { AuthCard, AuthLoading } from "@/component/auth/auth-card";
import { useAuth } from "@/component/auth/auth-provider";
import { FormError } from "@/component/auth/form-error";
import { isApiError } from "@/lib/api/api-erros";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";
import { PasswordRecoveryUnavailable, useSecurePasswordRecovery } from "./password-recovery-transport";

function readResetToken(fragment = window.location.hash) {
    const [token, ...extraTokens] = new URLSearchParams(fragment.slice(1)).getAll("token");
    return token && extraTokens.length === 0 && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function scrubResetToken() {
    const url = new URL(window.location.href);
    const hasFragmentToken = new URLSearchParams(url.hash.slice(1)).has("token");
    if (!hasFragmentToken && !url.searchParams.has("token")) return;
    if (hasFragmentToken) url.hash = "";
    url.searchParams.delete("token");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

export function ResetPasswordForm() {
    const secure = useSecurePasswordRecovery();
    if (secure === null) return <AuthLoading title="Reset your password" />;
    if (!secure) return <PasswordRecoveryUnavailable title="Reset your password" />;
    return <ResetPasswordFields />;
}

function ResetPasswordFields() {
    const { clearSession } = useAuth();
    const passwordHintId = useId();
    const [token, setToken] = useState(readResetToken);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [reset, setReset] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [passwordMismatch, setPasswordMismatch] = useState(false);

    useLayoutEffect(() => {
        scrubResetToken();

        function readNewLink() {
            const fragment = window.location.hash;
            if (!new URLSearchParams(fragment.slice(1)).has("token")) return;
            setToken(readResetToken(fragment));
            setReset(false);
            setError(null);
            setPasswordMismatch(false);
            scrubResetToken();
        }

        window.addEventListener("hashchange", readNewLink);
        return () => window.removeEventListener("hashchange", readNewLink);
    }, []);

    async function submitPassword(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!token || isSubmitting) return;

        const form = event.currentTarget;
        const data = new FormData(form);
        const password = String(data.get("password") ?? "");
        const matches = password === data.get("confirmPassword");
        setPasswordMismatch(!matches);
        setError(null);
        if (!matches) return;

        setIsSubmitting(true);
        try {
            await authApi.resetPassword(token, password);
            setToken(null);
            clearSession();
            setReset(true);
        } catch (error) {
            if (isApiError(error) && error.code === "AUTH_PASSWORD_RESET_INVALID") {
                setToken(null);
            } else {
                setError(error);
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <AuthCard title={reset ? "Password updated" : "Reset your password"}>
            {reset ? (
                <>
                    <p className="lede" role="status">You can now sign in with your new password.</p>
                    <Link className="button button-primary" href={ROUTES.login}>Sign in</Link>
                </>
            ) : token ? (
                <>
                    <form method="post" onSubmit={submitPassword}>
                        <label className="field">
                            New password
                            <input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} aria-describedby={passwordHintId} required />
                        </label>
                        <p className="field-hint" id={passwordHintId}>Use 8 to 128 characters.</p>
                        <label className="field">
                            Confirm new password
                            <input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} aria-invalid={passwordMismatch} onChange={() => setPasswordMismatch(false)} required />
                        </label>
                        {passwordMismatch && <p className="notice" role="alert">The passwords don’t match.</p>}
                        <FormError error={error} fallback="Could not reset your password. Try again." />
                        <button className="button button-primary" type="submit" disabled={isSubmitting}>
                            {isSubmitting ? "Updating password…" : "Update password"}
                        </button>
                    </form>
                    <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
                </>
            ) : (
                <>
                    <p className="lede" role="status">This reset link is missing, invalid, expired, or already used.</p>
                    <Link className="button button-primary" href={ROUTES.forgotPassword}>Request a new link</Link>
                    <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
                </>
            )}
        </AuthCard>
    );
}
