import Link from "next/link";
import { AuthCard } from "@/component/auth/auth-card";
import { ResendVerificationForm } from "@/features/auth/resend-verification-form";
import { ROUTES } from "@/lib/routes";

export default function InvalidVerificationLinkPage() {
    return (
        <AuthCard title="Verification link unavailable">
            <p className="lede">This link is missing, expired, or already used. If you already verified your email, you can sign in.</p>
            <ResendVerificationForm />
            <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
        </AuthCard>
    );
}
