"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { AuthCard } from "@/component/auth/auth-card";
import { requestConfig } from "@/lib/request/request-config";
import { ROUTES } from "@/lib/routes";

const subscribe = () => () => {};
const serverSnapshot = () => null;

function browserSnapshot() {
    const baseUrl = requestConfig.baseUrl;
    if (window.location.protocol !== "https:" || !baseUrl) return false;
    try {
        return new URL(baseUrl, window.location.origin).protocol === "https:";
    } catch {
        return false;
    }
}

export function useSecurePasswordRecovery() {
    return useSyncExternalStore<boolean | null>(subscribe, browserSnapshot, serverSnapshot);
}

export function PasswordRecoveryUnavailable({ title }: { title: string }) {
    return (
        <AuthCard title={title}>
            <p className="lede" role="status">Password recovery requires a secure Bonvoy connection.</p>
            <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
        </AuthCard>
    );
}
