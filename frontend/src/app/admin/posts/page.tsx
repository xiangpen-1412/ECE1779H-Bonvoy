"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCloudRequest } from "../admin-session";
import { CloudStatus } from "../admin-data";
import { Pager, PostReview, type Page, type AdminPost } from "../admin-controls";

export default function PostsPage() {
    const request = useCloudRequest();
    const [search, setSearch] = useState("");
    const [q, setQuery] = useState("");
    const [status, setStatus] = useState("all");
    const [page, setPage] = useState(1);
    const posts = useQuery({ queryKey: ["admin", "posts", q, status, page],
        queryFn: ({ signal }) => request<Page<AdminPost>>("posts?" + new URLSearchParams({ q, status, page: String(page) }), signal) });
    return <><header className="cloud-title"><div><h1>Posts</h1><p className="admin-subtitle">Review published stories and manage individual post visibility.</p></div></header>
        <section className="cloud-panel admin-panel">
            <form className="admin-toolbar" onSubmit={event => { event.preventDefault(); setQuery(search.trim()); setPage(1); }}>
                <label>Search posts<input type="search" placeholder="Title, author email or ID" value={search} onChange={event => setSearch(event.target.value)} /></label>
                <label>Visibility<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="all">All posts</option><option value="published">Published</option><option value="suspended">Suspended</option></select></label>
                <button className="button button-primary">Search</button>
                <button type="button" className="button button-secondary" disabled={posts.isFetching} onClick={() => void posts.refetch()}>Refresh</button>
            </form>
            {posts.error || !posts.data ? <CloudStatus error={posts.error} retry={posts.refetch} /> : <>
                <p className="admin-subtitle">{posts.data.total.toLocaleString()} posts</p>
                {!posts.data.items.length && <p className="admin-empty">No posts match these filters.</p>}
                {posts.data.items.map(post => <PostReview key={post.id} post={post} />)}
                <Pager data={posts.data} select={setPage} />
            </>}
        </section></>;
}
