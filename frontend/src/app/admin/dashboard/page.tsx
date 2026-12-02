"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useCloudRequest } from "../admin-session";
import { CloudStatus } from "../admin-data";

type Summary = { users: number; suspendedUsers: number; posts: number; publishedPosts: number; suspendedPosts: number };
export default function Dashboard() {
    const request = useCloudRequest();
    const summary = useQuery({ queryKey: ["admin", "summary"], queryFn: ({ signal }) => request<Summary>("summary", signal), refetchInterval: 30000 });
    return <div className="admin-stack"><header className="cloud-title"><div><h1>Overview</h1><p className="admin-subtitle">Your community and operations, in one place.</p></div>
        <button className="button button-secondary" disabled={summary.isFetching} onClick={() => void summary.refetch()}>Refresh</button></header>
        {summary.error || !summary.data ? <CloudStatus error={summary.error} retry={summary.refetch} /> : <div className="admin-stats">
            {[{ label: "Total users", value: summary.data.users, hint: `${summary.data.suspendedUsers} suspended accounts`, href: "/admin/users" },
                { label: "Total posts", value: summary.data.posts, hint: "All stories in the community", href: "/admin/posts" },
                { label: "Published posts", value: summary.data.publishedPosts, hint: "Visible to the community", href: "/admin/posts" },
                { label: "Suspended posts", value: summary.data.suspendedPosts, hint: "Hidden from public view", href: "/admin/posts" }].map(item =>
                <Link key={item.label} href={item.href} className="cloud-panel admin-stat"><span>{item.label}</span><strong>{item.value.toLocaleString()}</strong><small>{item.hint}</small></Link>)}
        </div>}
        <div className="admin-link-grid">{[
            ["Cloud overview", "Check service health, worker placement and resource monitoring.", "/admin/overview"],
            ["GitHub Actions", "Browse workflow history and inspect job steps without leaving admin.", "/admin/actions"],
            ["Database backups", "Find stored backup files, download snapshots and review job history.", "/admin/backups"],
            ["Activity log", "Review account and post moderation decisions.", "/admin/activity"],
        ].map(([title, description, href]) => <Link className="cloud-panel" href={href} key={href}><strong>{title} →</strong><span>{description}</span></Link>)}</div>
    </div>;
}
