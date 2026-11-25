"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/component/auth/form-error";
import { authApi } from "./api/auth-api";

export function ResendVerificationForm({ initialEmail = "" }: { initialEmail?: string }) {
    const [isSending, setIsSending] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<unknown>(null);

    async function resend(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSending) return;
        const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();

        setIsSending(true);
        setSubmitted(false);
        setError(null);
        try {
            await authApi.resendVerification(email);
            setSubmitted(true);
        } catch (error) {
            setError(error);
        } finally {
            setIsSending(false);
        }
    }

    return (
        <form id="resend" method="post" onSubmit={resend}>
            <label className="field">
                Email address
                <input name="email" type="email" autoComplete="email" defaultValue={initialEmail} maxLength={320} required />
            </label>
            <button type="submit" className="button button-secondary" disabled={isSending}>
                {isSending ? "Requesting link…" : "Resend verification email"}
            </button>
            {submitted && (
                <p className="notice" role="status">
                    If this address needs verification, a link will arrive shortly. Allow one minute before requesting another.
                </p>
            )}
            <FormError error={error} fallback="Could not request a verification email. Try again." />
        </form>
    );
}
