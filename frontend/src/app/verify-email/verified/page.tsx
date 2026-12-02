import Link from "next/link";
import { AuthCard } from "@/component/auth/auth-card";
import { ROUTES } from "@/lib/routes";

export default function EmailVerifiedPage() {
    return (
        <AuthCard title="Email verified">
            <p className="lede">Your account is ready. Sign in to get started.</p>
            <Link className="button button-primary" href={ROUTES.login}>Sign in</Link>
        </AuthCard>
    );
}
