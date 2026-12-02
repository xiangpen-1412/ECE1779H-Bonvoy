import { Suspense, type ReactNode } from "react";
import AuthRequire from "@/component/auth/auth-require";
import { MessagingFrame } from "@/features/messages/messaging";

export const metadata = { title: "Messages", robots: { index: false } };

export default function MessagesLayout({ children }: { children: ReactNode }) {
    return <Suspense fallback={<p className="shell notice" role="status">Loading messages…</p>}>
        <AuthRequire><MessagingFrame>{children}</MessagingFrame></AuthRequire>
    </Suspense>;
}
