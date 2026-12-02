"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/component/auth/auth-provider";
import { conversationApi, hasSecureMessagingTransport } from "./conversation-api";
import { MessagingFrame } from "./messaging";
import { MessagingPreview } from "./messaging-preview";

const subscribeToTransport = () => () => {};
const serverHasSecureTransport = () => false;

export function usePrivateMessagingAvailable(useCapability = true): boolean {
    const { me, status } = useAuth();
    const secure = useSyncExternalStore(subscribeToTransport, hasSecureMessagingTransport, serverHasSecureTransport);
    const accountId = me?.user.id;
    const canCheck = useCapability && secure && status === "authenticated" && Boolean(accountId);
    const capability = useQuery({
        queryKey: ["account", accountId ?? null, "private-messaging-availability"],
        enabled: canCheck,
        queryFn: async ({ signal }) => (await conversationApi.availability(signal)).enabled === true,
        retry: false,
        staleTime: 30_000,
        refetchInterval: query => query.state.status === "success" && query.state.data === true ? 30_000 : false,
    });

    return canCheck && capability.isSuccess && capability.data;
}

export function MessagingAvailabilityGate({ children }: { children: ReactNode }) {
    const available = usePrivateMessagingAvailable();
    const pathname = usePathname();

    if (available) return <MessagingFrame>{children}</MessagingFrame>;
    if (pathname === "/messages") return <MessagingPreview />;

    return <div className="shell page-section">
        <h1 className="editorial-title">Conversation unavailable</h1>
        <p className="lede">Live messaging requires a secure Bonvoy connection.</p>
        <Link className="button button-secondary" href="/messages">Try the messaging preview</Link>
    </div>;
}
