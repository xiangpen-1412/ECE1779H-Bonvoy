"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard, AuthLoading } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";
import { PasswordRecoveryUnavailable, useSecurePasswordRecovery } from "./password-recovery-transport";

export function ForgotPasswordForm() {
    const secure = useSecurePasswordRecovery();
    if (secure === null) return <AuthLoading title="Forgot your password?" />;
    if (!secure) return <PasswordRecoveryUnavailable title="Forgot your password?" />;
    return <ForgotPasswordFields />;
}

function ForgotPasswordFields() {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [requested, setRequested] = useState(false);
    const [error, setError] = useState<unknown>(null);

    async function requestReset(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSubmitting) return;

        const data = new FormData(event.currentTarget);
        const email = String(data.get("email") ?? "").trim();
        setIsSubmitting(true);
        setError(null);
        try {
            await authApi.forgotPassword(email);
            setRequested(true);
        } catch (error) {
            setError(error);
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <AuthCard title={requested ? "Check your email" : "Forgot your password?"}>
            {requested ? (
                <>
                    <p className="lede" role="status">
                        If this address is eligible for a password reset, you’ll receive an email with a reset link.
                    </p>
                    <button className="button button-secondary" type="button" onClick={() => setRequested(false)}>
                        Request another link
                    </button>
                </>
            ) : (
                <form method="post" onSubmit={requestReset}>
                    <p className="lede">Enter the email address you use to sign in to Bonvoy.</p>
                    <label className="field">
                        Email address
                        <input name="email" type="email" autoComplete="email" maxLength={320} required />
                    </label>
                    <FormError error={error} fallback="Could not request a reset link. Try again." />
                    <button className="button button-primary" type="submit" disabled={isSubmitting}>
                        {isSubmitting ? "Requesting link…" : "Send reset link"}
                    </button>
                </form>
            )}
            <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
        </AuthCard>
    );
}
