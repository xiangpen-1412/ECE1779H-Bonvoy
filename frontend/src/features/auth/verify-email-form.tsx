"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthCard } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { isApiError } from "@/lib/api/api-erros";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";
import { ResendVerificationForm } from "./resend-verification-form";

export function VerifyEmailForm() {
    const searchParams = useSearchParams();
    const [token, setToken] = useState(() => {
        const value = searchParams.get("token");
        return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
    });
    const [isVerifying, setIsVerifying] = useState(false);
    const [verified, setVerified] = useState(false);
    const [error, setError] = useState<unknown>(null);

    useEffect(() => {
        const url = new URL(window.location.href);
        if (!url.searchParams.has("token")) return;
        url.searchParams.delete("token");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }, []);

    async function verify() {
        if (!token || isVerifying) return;
        setIsVerifying(true);
        setError(null);
        try {
            await authApi.verifyEmail(token);
            setToken(null);
            setVerified(true);
        } catch (error) {
            setError(error);
            if (isApiError(error) && (
                error.code === "AUTH_EMAIL_VERIFICATION_INVALID" || error.code === "VALIDATION_ERROR"
            )) {
                setToken(null);
            }
        } finally {
            setIsVerifying(false);
        }
    }

    return (
        <AuthCard title={verified ? "Email verified" : "Verify your email"}>
            {verified ? (
                <>
                    <p className="lede" role="status">Your account is ready. Sign in to get started.</p>
                    <Link className="button button-primary" href={ROUTES.login}>Sign in</Link>
                </>
            ) : (
                <>
                    <FormError error={error} fallback="Could not verify your email. Try again." />
                    {token ? (
                        <>
                            <p className="lede">Confirm that this email address belongs to you.</p>
                            <button type="button" className="button button-primary" onClick={verify} disabled={isVerifying}>
                                {isVerifying ? "Verifying…" : "Confirm email address"}
                            </button>
                        </>
                    ) : (
                        <>
                            <p className="lede">If your verification link is missing or expired, request a new one.</p>
                            <ResendVerificationForm />
                        </>
                    )}
                    <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
                </>
            )}
        </AuthCard>
    );
}
