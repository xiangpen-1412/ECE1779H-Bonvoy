import { Suspense, type ReactNode } from "react";
import { MessagingAvailabilityGate } from "@/features/messages/messaging-availability";

export const metadata = { title: "Messages", robots: { index: false } };

export default function MessagesLayout({ children }: { children: ReactNode }) {
    return <Suspense fallback={<p className="shell notice" role="status">Loading messages…</p>}>
        <MessagingAvailabilityGate>{children}</MessagingAvailabilityGate>
    </Suspense>;
}
