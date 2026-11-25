import { useId, type ReactNode } from "react";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
    const titleId = useId();

    return (
        <div className="auth-shell">
            <section className="auth-card" aria-labelledby={titleId}>
                <h1 id={titleId}>{title}</h1>
                {children}
            </section>
        </div>
    );
}

export function AuthLoading({ title }: { title: string }) {
    return (
        <AuthCard title={title}>
            <p className="lede" role="status">Loading…</p>
        </AuthCard>
    );
}
