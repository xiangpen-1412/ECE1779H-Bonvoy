import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthLoading } from "@/component/auth/auth-card";
import { VerifyEmailForm } from "@/features/auth/verify-email-form";

export const metadata: Metadata = {
    title: "Verify your email",
    referrer: "no-referrer",
    robots: { index: false, follow: false },
};

export default function VerifyEmailPage() {
    return (
        <Suspense fallback={<AuthLoading title="Verify your email" />}>
            <VerifyEmailForm />
        </Suspense>
    );
}
