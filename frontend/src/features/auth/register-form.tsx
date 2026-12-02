"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthCard } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { useAuth } from "@/component/auth/auth-provider";
import { isApiError } from "@/lib/api/api-erros";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";
import { authHref } from "./redirect";
import { ResendVerificationForm } from "./resend-verification-form";

export function RegisterForm() {
    const loginHref = authHref(ROUTES.login, useSearchParams().get("redirect"));
    const { status } = useAuth();
    const passwordId = useId();
    const passwordHintId = passwordId + "-hint";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
    const [resendEmail, setResendEmail] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);

    async function register(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSubmitting || status !== "unauthenticated") return;
        const data = new FormData(event.currentTarget);
        const email = String(data.get("email") ?? "").trim();

        setIsSubmitting(true);
        setError(null);
        setResendEmail(null);
        try {
            await authApi.register({
                firstName: String(data.get("firstName") ?? "").trim(),
                lastName: String(data.get("lastName") ?? "").trim(),
                email,
                password: String(data.get("password") ?? ""),
            });
            setRegisteredEmail(email);
        } catch (error) {
            setError(error);
            if (isApiError(error)) {
                if (error.code === "MAIL_DELIVERY_FAILED") setRegisteredEmail(email);
                if (error.code === "AUTH_EMAIL_ALREADY_EXISTS") setResendEmail(email);
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    if (status === "authenticated") {
        return (
            <AuthCard title="Your account is ready">
                <Link className="button button-primary" href="/profile">View your profile</Link>
            </AuthCard>
        );
    }

    return (
        <AuthCard title={registeredEmail ? "Verify your email" : "Create an account"}>
            {registeredEmail ? (
                <>
                    {error ? (
                        <FormError error={error} fallback="Your account is ready. Request a new verification link below." />
                    ) : (
                        <p className="lede" role="status">
                            We sent a verification link to <strong>{registeredEmail}</strong>.
                            Open the link to verify your email. Then you can sign in.
                        </p>
                    )}
                    <ResendVerificationForm initialEmail={registeredEmail} />
                </>
            ) : (
                <>
                    <p className="lede">Share your travels and start conversations with other travelers.</p>
                    <form method="post" onSubmit={register}>
                        <div className="form-grid">
                            <label className="field">
                                First name
                                <input name="firstName" autoComplete="given-name" maxLength={100} required />
                            </label>
                            <label className="field">
                                Last name
                                <input name="lastName" autoComplete="family-name" maxLength={100} required />
                            </label>
                        </div>
                        <label className="field">
                            Email address
                            <input name="email" type="email" autoComplete="email" maxLength={320} required />
                        </label>
                        <div className="field">
                            <label htmlFor={passwordId}>Password</label>
                            <input
                                id={passwordId}
                                name="password"
                                type="password"
                                autoComplete="new-password"
                                aria-describedby={passwordHintId}
                                minLength={8}
                                maxLength={128}
                                required
                            />
                            <small id={passwordHintId}>Use at least eight characters.</small>
                        </div>
                        <FormError error={error} fallback="Could not create your account. Try again." />
                        <button className="button button-primary" disabled={isSubmitting || status === "loading"} type="submit">
                            {isSubmitting ? "Creating account…" : "Create an account"}
                        </button>
                    </form>
                    {resendEmail && <ResendVerificationForm initialEmail={resendEmail} />}
                </>
            )}
            <p>Already registered? <Link className="text-link" href={loginHref}>Sign in</Link></p>
        </AuthCard>
    );
}
