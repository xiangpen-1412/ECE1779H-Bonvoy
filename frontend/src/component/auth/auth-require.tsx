"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { useAuth } from "@/component/auth/auth-provider";
import { authHref } from "@/features/auth/redirect";

export default function AuthRequire({ children }: { children: ReactNode }) {
    const { status } = useAuth();
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        if (status === "unauthenticated") {
            const { search, hash } = window.location;
            router.replace(authHref(ROUTES.login, pathname + search + hash));
        }
    }, [status, pathname, router]);

    if (status === "authenticated") {
        return <>{children}</>;
    }

    return (
        <div className="shell">
            <p className="notice" role="status">
                {status === "loading" ? "Checking your session…" : "Opening sign in…"}
            </p>
        </div>
    );
}
