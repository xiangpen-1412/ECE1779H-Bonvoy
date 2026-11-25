import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthLoading } from "@/component/auth/auth-card";
import { RegisterForm } from "@/features/auth/register-form";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
    return (
        <Suspense fallback={<AuthLoading title="Create an account" />}>
            <RegisterForm />
        </Suspense>
    );
}
