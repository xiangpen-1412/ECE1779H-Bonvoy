"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthCard } from "@/component/auth/auth-card";
import { requestConfig } from "@/lib/request/request-config";
import { ROUTES } from "@/lib/routes";
import { authApi } from "./api/auth-api";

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

function useSecureTransport() {
    return useSyncExternalStore<boolean | null>(subscribe, browserSnapshot, serverSnapshot);
}

export function useSecurePasswordRecovery() {
    const secure = useSecureTransport();
    const availability = useQuery({
        queryKey: ["auth", "password-recovery-status"],
        queryFn: ({ signal }) => authApi.passwordRecoveryStatus(AbortSignal.any([signal, AbortSignal.timeout(5_000)])),
        enabled: secure === true,
        retry: false,
        networkMode: "always",
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    });

    if (secure !== true) return secure;
    if (availability.isPending || availability.isFetching) return null;
    return availability.isSuccess && availability.data.available === true;
}

export function PasswordRecoveryUnavailable({ title }: { title: string }) {
    const secure = useSecureTransport();
    return (
        <AuthCard title={title}>
            <p className="lede" role="status">
                {secure ? "Password recovery is currently unavailable." : "Password recovery requires a secure Bonvoy connection."}
            </p>
            <Link className="text-link" href={ROUTES.login}>Back to sign in</Link>
        </AuthCard>
    );
}
