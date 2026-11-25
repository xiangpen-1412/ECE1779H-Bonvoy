import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthLoading } from "@/component/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
    return (
        <Suspense fallback={<AuthLoading title="Sign in" />}>
            <LoginForm />
        </Suspense>
    );
}
