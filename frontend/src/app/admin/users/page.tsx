"use client";

import Image from "next/image";
import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { FormError } from "@/component/auth/form-error";
import { CloudStatus, utc } from "../admin-data";
import { useCloudRequest } from "../admin-session";
import "./users.css";

type Status = "ACTIVE" | "DISABLED" | "PENDING_VERIFICATION";
type Account = {
    id: string; email: string; firstName: string | null; lastName: string | null;
    status: Status; isAdministrator: boolean; createdAt: string; postCount: number;
};
type Post = {
    id: string; title: string; content: string; tags: string[]; destinationName: string | null;
    imageUrl: string | null; createdAt: string;
};
type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

function accountName(user: Account) {
    return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
}

function AccountStatus({ status }: { status: Status }) {
    const labels = { ACTIVE: "Active", DISABLED: "Suspended", PENDING_VERIFICATION: "Awaiting verification" };
    return <span className={"usr-status usr-" + status.toLowerCase()}>{labels[status]}</span>;
}

function Pager({ data, select }: { data: Page<unknown>; select: (page: number) => void }) {
    const pages = Math.ceil(data.total / data.pageSize);
    if (pages <= 1) return null;
    return <nav className="usr-pager" aria-label="Pagination">
        <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => select(data.page - 1)}>Previous</button>
        <span>Page {data.page} of {pages}</span>
        <button type="button" className="button button-secondary" disabled={data.page >= pages} onClick={() => select(data.page + 1)}>Next</button>
    </nav>;
}

function AccountReview({ user, back, update }: { user: Account; back: () => void; update: (user: Account) => void }) {
    const request = useCloudRequest();
    const client = useQueryClient();
    const [page, setPage] = useState(1);
    const [confirming, setConfirming] = useState(false);
    const path = "users/" + encodeURIComponent(user.id);
    const posts = useQuery({
        queryKey: ["admin", "user-posts", user.id, page],
        queryFn: ({ signal }) => request<Page<Post>>(path + "/posts?page=" + page, signal),
    });
    const changeStatus = useMutation({
        mutationFn: (disabled: boolean) => request<{ id: string; status: Status }>(path + "/status", undefined, {
            method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disabled }),
        }),
        onSuccess: ({ status }) => {
            update({ ...user, status });
            setConfirming(false);
            void client.invalidateQueries({ queryKey: ["admin", "users"] });
        },
    });
    const suspended = user.status === "DISABLED";
    return <div className="usr-review">
        <button type="button" className="usr-back" disabled={changeStatus.isPending} onClick={back}><ArrowLeft size={15} aria-hidden="true" /> All accounts</button>
        <header className="cloud-title"><h1>{accountName(user)}</h1></header>
        <section className="cloud-panel usr-panel" aria-label="Account details">
            <div className="usr-heading"><h2>Account details</h2><AccountStatus status={user.status} /></div>
            <dl className="usr-details">
                <div><dt>Email</dt><dd>{user.email}</dd></div>
                <div><dt>Joined</dt><dd>{utc(user.createdAt)}</dd></div>
                <div><dt>User ID</dt><dd><code>{user.id}</code></dd></div>
                <div><dt>Access</dt><dd>{user.isAdministrator ? "Administrator" : "Member"}</dd></div>
            </dl>
            {!user.isAdministrator && <div className="usr-action">
                {confirming ? <>
                    <p>{suspended ? "Restore account access for " : "Suspend account access for "}<strong>{user.email}</strong>?</p>
                    <button type="button" className={suspended ? "button button-primary" : "button button-danger"}
                        disabled={changeStatus.isPending} onClick={() => changeStatus.mutate(!suspended)}>
                        {changeStatus.isPending ? "Saving…" : suspended ? "Confirm restore" : "Confirm suspension"}
                    </button>
                    <button type="button" className="button button-secondary" disabled={changeStatus.isPending}
                        onClick={() => { setConfirming(false); changeStatus.reset(); }}>Cancel</button>
                </> : <button type="button" className={suspended ? "button button-secondary" : "button button-danger"}
                    onClick={() => { changeStatus.reset(); setConfirming(true); }}>{suspended ? "Restore account" : "Suspend account"}</button>}
                {changeStatus.isSuccess && <span role="status">Account status updated.</span>}
                <FormError error={changeStatus.error} fallback="Could not update this account." />
            </div>}
        </section>
        <section className="cloud-panel usr-panel" aria-labelledby="usr-posts">
            <div className="usr-heading"><h2 id="usr-posts">Published posts</h2>{posts.data && <span>{posts.data.total.toLocaleString()} total</span>}</div>
            {!posts.data ? <CloudStatus error={posts.error} retry={() => void posts.refetch()} /> : <>
                {posts.data.items.length === 0 && <p className="usr-empty">This account has no published posts.</p>}
                {posts.data.items.map(post => <details className="usr-post" key={post.id}>
                    <summary><ChevronRight size={16} aria-hidden="true" /><strong>{post.title}</strong><time dateTime={post.createdAt}>{utc(post.createdAt)}</time></summary>
                    <div className="usr-post-body">
                        {post.destinationName && <p><strong>Destination</strong> · {post.destinationName}</p>}
                        <p>{post.content}</p>
                        {post.tags.length > 0 && <p className="usr-tags">{post.tags.map(tag => "#" + tag).join("  ")}</p>}
                        {post.imageUrl && <Image src={post.imageUrl} alt={"Photo from " + post.title} width={560} height={360} unoptimized />}
                    </div>
                </details>)}
                <Pager data={posts.data} select={setPage} />
            </>}
        </section>
    </div>;
}

export default function UsersPage() {
    const request = useCloudRequest();
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<Account | null>(null);
    const users = useQuery({
        queryKey: ["admin", "users", query, page],
        queryFn: ({ signal }) => request<Page<Account>>("users?" + new URLSearchParams({ q: query, page: String(page) }), signal),
        enabled: !selected,
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setQuery(search.trim());
        setPage(1);
    }

    if (selected) return <AccountReview key={selected.id} user={selected} back={() => setSelected(null)} update={setSelected} />;
    return <>
        <header className="cloud-title"><h1>User accounts</h1></header>
        <section className="cloud-panel usr-panel" aria-labelledby="usr-accounts">
            <div className="usr-heading"><h2 id="usr-accounts">Account directory</h2>
                {users.data && <span>{users.data.total.toLocaleString()} {users.data.total === 1 ? "account" : "accounts"}</span>}
            </div>
            <form className="usr-search" role="search" onSubmit={submit}>
                <label htmlFor="usr-search">Search accounts</label>
                <div><input type="search" id="usr-search" placeholder="Name, email or user ID" value={search} onChange={event => setSearch(event.target.value)} />
                    <button className="button button-primary" type="submit"><Search size={15} aria-hidden="true" />Search</button>
                    {query && <button className="button button-secondary" type="button" onClick={() => { setSearch(""); setQuery(""); setPage(1); }}>Clear</button>}
                </div>
            </form>
            {!users.data ? <CloudStatus error={users.error} retry={() => void users.refetch()} /> : <>
                {users.data.items.length === 0 ? <p className="usr-empty">{query ? "No accounts match this search." : "No accounts yet."}</p> :
                    <div className="cloud-scroll"><table className="cloud-table usr-table"><thead><tr>
                        <th scope="col">Account</th><th scope="col">Status</th><th scope="col">Posts</th>
                    </tr></thead><tbody>{users.data.items.map(user => <tr key={user.id}>
                        <td><button className="usr-account" type="button" onClick={() => setSelected(user)}>
                            <span>{accountName(user)} <ChevronRight size={13} aria-hidden="true" /></span>
                            {accountName(user) !== user.email && <small>{user.email}</small>}
                        </button></td><td><AccountStatus status={user.status} /></td><td>{user.postCount.toLocaleString()}</td>
                    </tr>)}</tbody></table></div>}
                <Pager data={users.data} select={setPage} />
            </>}
        </section>
    </>;
}
