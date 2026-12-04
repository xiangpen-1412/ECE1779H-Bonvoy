import { Suspense, type ReactNode } from "react";
import { MessagingAvailabilityGate } from "@/features/messages/messaging-availability";
import { ProfileNavigation } from "@/features/profile/profile-navigation";
import styles from "@/features/profile/profile-navigation.module.css";

export const metadata = { title: "Messages", robots: { index: false } };

export default function MessagesLayout({ children }: { children: ReactNode }) {
    return <div className={styles.messagePage}>
        <div className={`shell ${styles.messageNavigation}`}><ProfileNavigation active="messages" /></div>
        <Suspense fallback={<p className="shell notice" role="status">Loading messages…</p>}>
            <MessagingAvailabilityGate>{children}</MessagingAvailabilityGate>
        </Suspense>
    </div>;
}
