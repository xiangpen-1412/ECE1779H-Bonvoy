import type { Metadata } from "next";
import { Suspense } from "react";
import AuthRequire from "@/component/auth/auth-require";
import { Circles } from "@/features/circles/circles";

export const metadata: Metadata = { title: "Travel circles", robots: { index: false } };

export default function CirclesPage() {
    return <Suspense fallback={<p className="shell notice" role="status">Loading travel circles…</p>}>
        <AuthRequire><Circles /></AuthRequire>
    </Suspense>;
}
