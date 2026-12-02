"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/component/auth/auth-provider";
import { FailureNotice } from "@/features/travel/travel-ui";
import { isApiError } from "@/lib/api/api-erros";
import { conversationApi, hasSecureMessagingTransport } from "./conversation-api";
import { messagesPath } from "./message-paths";
import { MessagingFrame } from "./messaging";
import { MessagingPreview } from "./messaging-preview";

const subscribeToTransport = () => () => {};
const serverHasSecureTransport = () => null;

function useMessagingCapability(useCapability = true) {
    const { me, status } = useAuth();
    const secure = useSyncExternalStore<boolean | null>(subscribeToTransport, hasSecureMessagingTransport, serverHasSecureTransport);
    const accountId = me?.user.id;
    const canCheck = useCapability && secure === true && status === "authenticated" && Boolean(accountId);
    const capability = useQuery({
        queryKey: ["account", accountId ?? null, "private-messaging-availability"],
        enabled: canCheck,
        queryFn: async ({ signal }) => (await conversationApi.availability(signal)).enabled === true,
        retry: false,
        staleTime: 30_000,
        refetchInterval: query => query.state.status === "success" && query.state.data === true ? 30_000 : false,
    });

    return {
        available: canCheck && capability.isSuccess && capability.data,
        loading: secure === null || status === "loading" || (canCheck && capability.isPending),
        error: canCheck ? capability.error : null,
        retry: capability.refetch,
    };
}

export function usePrivateMessagingAvailable(useCapability = true): boolean {
    return useMessagingCapability(useCapability).available;
}

export function MessagingAvailabilityGate({ children }: { children: ReactNode }) {
    const { available, loading, error, retry } = useMessagingCapability();
    const pathname = usePathname();
    const recipientId = useSearchParams().get("to");

    if (loading) return <p className="shell notice" role="status">Loading messages…</p>;
    if (available) return <MessagingFrame>{children}</MessagingFrame>;
    if (error && !(isApiError(error) && error.status === 404)) return <div className="shell page-section">
        <h1 className="editorial-title">Messages</h1>
        <FailureNotice retry={() => void retry()}>Could not check whether messaging is available.</FailureNotice>
    </div>;
    if (pathname === messagesPath && !recipientId) return <MessagingPreview />;

    return <div className="shell page-section">
        <h1 className="editorial-title">Conversation unavailable</h1>
        <p className="lede">Live messaging requires a secure Bonvoy connection.</p>
        <Link className="button button-secondary" href={messagesPath}>Back to Messages</Link>
    </div>;
}
