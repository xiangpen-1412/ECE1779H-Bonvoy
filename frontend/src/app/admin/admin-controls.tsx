"use client";
import Image from "next/image";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormError } from "@/component/auth/form-error";
import { useCloudRequest } from "./admin-session";
import { utc } from "./admin-data";

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
export type AdminPost = { id: string; title: string; content: string; tags: string[]; createdAt: string;
    suspendedAt: string | null; suspensionReason: string | null; imageUrl: string | null;
    destinationName: string | null; author?: { id: string; email: string } };
export function Pager({ data, select }: { data: Omit<Page<unknown>, "items">; select: (page: number) => void }) {
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (pages === 1 && data.page === 1) return null;
    return <nav className="admin-toolbar" aria-label="Pagination" style={{ justifyContent: "flex-end", marginTop: 20, marginBottom: 0 }}>
        <button className="button button-secondary" disabled={data.page <= 1} onClick={() => select(data.page - 1)}>Previous</button>
        <span>Page {data.page} of {pages}</span>
        <button className="button button-secondary" disabled={data.page >= pages} onClick={() => select(data.page + 1)}>Next</button>
    </nav>;
}
export function Status({ value }: { value: string }) {
    const tone = ["success", "published", "Succeeded"].includes(value) ? "good"
        : ["failure", "timed_out", "suspended", "Failed", "action_required"].includes(value) ? "bad"
            : ["in_progress", "queued", "Running", "Pending", "waiting", "pending"].includes(value) ? "busy" : undefined;
    return <span className="admin-status" data-tone={tone}>{value.replaceAll("_", " ")}</span>;
}
export function PostReview({ post }: { post: AdminPost }) {
    const request = useCloudRequest();
    const client = useQueryClient();
    const [confirming, setConfirming] = useState(false);
    const [reason, setReason] = useState("");
    const suspended = Boolean(post.suspendedAt);
    const change = useMutation({
        mutationFn: () => request(`posts/${post.id}/status`, undefined, { method: "PATCH",
            headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suspended: !suspended, reason: reason.trim() }) }),
        onSuccess: async () => {
            setConfirming(false); setReason("");
            await client.invalidateQueries({ queryKey: ["admin"] });
        },
    });
    return <details className="admin-post"><summary><strong>{post.title}</strong><Status value={suspended ? "suspended" : "published"} /></summary>
        <div className="admin-post-content">
            <p className="admin-subtitle">{post.author?.email && `${post.author.email} · `}{utc(post.createdAt)}{post.destinationName && ` · ${post.destinationName}`}</p>
            <p>{post.content}</p>
            {post.tags.length > 0 && <p className="admin-subtitle">{post.tags.map(tag => `#${tag}`).join(" ")}</p>}
            {post.imageUrl && <Image src={post.imageUrl} alt={`Photo from ${post.title}`} width={560} height={360} unoptimized />}
            {post.suspendedAt && <p className="admin-notice">Suspended {utc(post.suspendedAt)} · {post.suspensionReason}</p>}
            {confirming ? <form className="admin-confirm" onSubmit={event => { event.preventDefault(); if (!change.isPending) change.mutate(); }}>
                <strong>{suspended ? "Restore this post to public view?" : "Hide this post from public view?"}</strong>
                <p>The author’s account will keep its current status.</p>
                <label htmlFor={`reason-${post.id}`}>Reason<textarea id={`reason-${post.id}`} className="admin-reason" required maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /></label>
                <div className="admin-actions"><button className={suspended ? "button button-primary" : "button button-danger"} disabled={change.isPending || !reason.trim()}>{change.isPending ? "Saving…" : suspended ? "Confirm restore" : "Confirm suspension"}</button>
                    <button className="button button-secondary" type="button" disabled={change.isPending} onClick={() => { setConfirming(false); change.reset(); }}>Cancel</button></div>
            </form> : <div><button className={suspended ? "button button-secondary" : "button button-danger"} disabled={change.isPending} onClick={() => { change.reset(); setConfirming(true); }}>{suspended ? "Restore post" : "Suspend post"}</button></div>}
            <FormError error={change.error} fallback="Could not update this post." />
            {change.isSuccess && <p role="status">Post status updated.</p>}
        </div>
    </details>;
}
