"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/component/auth/auth-provider";
import { AuthCard } from "@/component/auth/auth-card";
import { FormError } from "@/component/auth/form-error";
import { isApiError } from "@/lib/api/api-erros";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";
import { useSecurePasswordRecovery } from "./password-recovery-transport";
import { authHref, safeReturnPath } from "./redirect";
import { ResendVerificationForm } from "./resend-verification-form";

export function LoginForm() {
    const router = useRouter();
    const returnPath = safeReturnPath(useSearchParams().get("redirect"));
    const { createSession, status } = useAuth();
    const securePasswordRecovery = useSecurePasswordRecovery();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [verificationEmail, setVerificationEmail] = useState<string | null>(null);

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSubmitting || status !== "unauthenticated") return;
        const data = new FormData(event.currentTarget);
        const email = String(data.get("email") ?? "").trim();

        setIsSubmitting(true);
        setError(null);
        setVerificationEmail(null);
        try {
            const response = await authApi.login({
                email,
                password: String(data.get("password") ?? ""),
                rememberMe: data.has("rememberMe"),
            });
            await createSession(response);
            router.replace(returnPath);
        } catch (error) {
            setError(error);
            if (isApiError(error) && error.code === "AUTH_EMAIL_VERIFICATION_REQUIRED") {
                setVerificationEmail(email);
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <AuthCard title="Sign in">
            {status === "authenticated" ? (
                <>
                    <p className="lede">You’re signed in.</p>
                    <Link className="button button-primary" href={returnPath}>Continue</Link>
                </>
            ) : (
                <>
                    <form method="post" onSubmit={signIn}>
                        <label className="field">
                            Email address
                            <input name="email" type="email" autoComplete="username" maxLength={320} required />
                        </label>
                        <label className="field">
                            Password
                            <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
                        </label>
                        {securePasswordRecovery && <Link className="text-link" href={ROUTES.forgotPassword}>Forgot password?</Link>}
                        <label className="field-hint remember-me">
                            <input className="accent-emerald-900" name="rememberMe" type="checkbox" />
                            Keep me signed in
                        </label>
                        <FormError error={error} fallback="Could not sign in. Check your connection and try again." />
                        <button type="submit" className="button button-primary" disabled={isSubmitting || status === "loading"}>
                            {isSubmitting ? "Signing in…" : "Sign in"}
                        </button>
                    </form>
                    {verificationEmail && <ResendVerificationForm initialEmail={verificationEmail} />}
                    <p>
                        New to Bonvoy?{" "}
                        <Link className="text-link" href={authHref(ROUTES.register, returnPath)}>Create an account</Link>
                    </p>
                </>
            )}
        </AuthCard>
    );
}
