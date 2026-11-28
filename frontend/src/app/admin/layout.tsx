import { Suspense, type ReactNode } from "react";
import { AdminSession } from "./admin-session";
import "./cloud.css";

export const metadata = { title: "Bonvoy Cloud", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
    return (
        <Suspense fallback={<div className="cloud-frame"><div className="cloud-container cloud-page"><p role="status">Opening Bonvoy Cloud…</p></div></div>}>
            <AdminSession>{children}</AdminSession>
        </Suspense>
    );
}
