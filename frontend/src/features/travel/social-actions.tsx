"use client";

import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FriendProfileAction } from "@/features/circles/friend-actions";
import { usePrivateMessagingAvailable } from "@/features/messages/messaging-availability";
import { composeMessagePath } from "@/features/messages/message-paths";
import { isApiError } from "@/lib/api/api-erros";
import { tasteKey } from "@/features/taste/taste-api";
import { request } from "@/lib/request/request";
import { PlaceName } from "./place-name";
import { describeFailure } from "./travel-api";
import { FailureNotice, LocalDate, MoreButton, PersonAvatar, PostFeed, useViewerId } from "./travel-ui";

type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
type PlaceSummary = { id: string; name: string; country: string | null; subtitle: string | null; attribution: string | null };
type Saved = { createdAt: string; post: { id: string; title: string; destination: PlaceSummary | null } };
type Visit = { destinationId: string; rating: number | null; createdAt: string; destination: PlaceSummary };
type Person = { id: string; firstName: string | null; lastName: string | null; bio: string | null; isFollowing: boolean };
type Author = Person & { followerCount: number; followingCount: number; postCount: number };

const authorPath = (id: string) => "/api/user/" + encodeURIComponent(id);
const postPath = (id: string) => "/api/posts/" + encodeURIComponent(id);
const destinationPath = (id: string) => "/api/destinations/" + encodeURIComponent(id);
const activityKey = (viewerId: string | null, kind: "bookmarks" | "visits") => ["account", viewerId, kind] as const;
const nextPage = <T,>(page: Page<T>) => page.page * page.pageSize < page.total ? page.page + 1 : undefined;

function fetchPage<T>(endpoint: string, page: number, signal: AbortSignal, pageSize = 20) {
    return request<Page<T>>(endpoint + "?" + new URLSearchParams({ page: String(page), pageSize: String(pageSize) }), { signal });
}

async function findInPages<T>(endpoint: string, predicate: (item: T) => boolean, signal: AbortSignal): Promise<T | undefined> {
    let page: number | undefined = 1;
    while (page !== undefined) {
        signal.throwIfAborted();
        const result: Page<T> = await fetchPage(endpoint, page, signal, 50);
        const match = result.items.find(predicate);
        if (match) return match;
        page = nextPage(result);
    }
}

export function BookmarkButton({ postId }: { postId: string }) {
    const viewerId = useViewerId();
    const client = useQueryClient();
    const key = [...activityKey(viewerId, "bookmarks"), "membership", postId];
    const state = useQuery({
        queryKey: key,
        enabled: Boolean(viewerId),
        queryFn: async ({ signal }) => Boolean(await findInPages<Saved>("/api/user/me/bookmarks", item => item.post.id === postId, signal)),
    });
    const mutation = useMutation({
        mutationFn: (bookmarked: boolean) => request<{ bookmarked: boolean }>(postPath(postId) + "/bookmark", { method: bookmarked ? "PUT" : "DELETE" }),
        onSuccess: ({ bookmarked }) => {
            client.setQueryData(key, bookmarked);
            void client.invalidateQueries({ queryKey: [...activityKey(viewerId, "bookmarks"), "list"] });
        },
    });

    if (!viewerId) return null;
    return <>
        <button className="button button-secondary" type="button"
            aria-pressed={state.data}
            disabled={!state.isSuccess || mutation.isPending}
            onClick={() => mutation.mutate(!state.data)}>
            {state.isPending ? "Checking bookmark…" : state.data ? "Remove bookmark" : "Bookmark"}
        </button>
        {state.isError && <FailureNotice retry={() => void state.refetch()}>Could not check bookmark status.</FailureNotice>}
        {mutation.isError && <span className="field-error" role="alert">{describeFailure(mutation.error, "Could not update bookmark.")}</span>}
    </>;
}

function name(person: Person) {
    return [person.firstName, person.lastName].filter(Boolean).join(" ") || "Traveler";
}

function Connections({ id, viewerId, direction }: { id: string; viewerId: string; direction: "followers" | "following" }) {
    const list = useInfiniteQuery({
        queryKey: ["account", viewerId, "author", id, direction],
        initialPageParam: 1,
        queryFn: ({ pageParam, signal }) => fetchPage<Person>(authorPath(id) + "/" + direction, pageParam, signal),
        getNextPageParam: nextPage,
    });
    const people = list.data?.pages.flatMap(page => page.items) ?? [];
    return <>
        {list.isPending && <p role="status">Loading {direction}…</p>}
        {list.isError && <FailureNotice retry={() => void list.refetch()}>Could not load {direction}.</FailureNotice>}
        {list.isSuccess && !people.length && <p>No people to show.</p>}
        {people.length > 0 && <ul className="comment-list">{people.map(person => <li key={person.id}>
            <Link className="text-link" href={"/authors/" + person.id}>{name(person)}</Link>
            {person.bio && <p>{person.bio}</p>}
        </li>)}</ul>}
        {list.hasNextPage && <MoreButton busy={list.isFetchingNextPage} action={() => void list.fetchNextPage()} />}
    </>;
}

export function AuthorProfile({ id }: { id: string }) {
    const viewerId = useViewerId();
    const messagingAvailable = usePrivateMessagingAvailable(Boolean(viewerId) && viewerId !== id);
    const client = useQueryClient();
    const [connections, setConnections] = useState<"followers" | "following" | null>(null);
    const key = ["account", viewerId, "author", id];
    const profile = useQuery({
        queryKey: key,
        queryFn: ({ signal }) => request<Author>(authorPath(id), { signal }),
        enabled: Boolean(viewerId),
    });
    const follow = useMutation({
        mutationFn: (enabled: boolean) => request<{ authorId: string; isFollowing: boolean }>(authorPath(id) + "/follow", { method: enabled ? "PUT" : "DELETE" }),
        onSuccess: ({ isFollowing }) => {
            client.setQueryData<Author>(key, before => before ? { ...before, isFollowing } : before);
            void client.invalidateQueries({ queryKey: key });
            void client.invalidateQueries({ queryKey: ["account", viewerId, "posts"] });
        },
    });
    if (!viewerId || profile.isPending) return <p role="status">Loading author…</p>;
    if (profile.isError) return isApiError(profile.error) && profile.error.status === 404 ?
        <div className="empty-panel"><p>This author is unavailable.</p><Link className="text-link" href="/">Return to the journal</Link></div> :
        <FailureNotice retry={() => void profile.refetch()}>Could not load author.</FailureNotice>;

    const author = profile.data;
    return <>
        <header className="page-heading">
            <PersonAvatar person={author} /><p className="eyebrow">Traveler profile</p>
            <h1 className="editorial-title">{name(author)}</h1>
            {author.bio && <p className="lede">{author.bio}</p>}
            {author.id !== viewerId && <div className="inline-actions">
                <FriendProfileAction viewerId={viewerId} person={author} />
                {messagingAvailable && <Link className="button button-secondary" href={composeMessagePath(author.id)}>Message</Link>}
                <button className="button button-secondary" type="button"
                    disabled={follow.isPending || profile.isFetching} onClick={() => follow.mutate(!author.isFollowing)}>
                    {author.isFollowing ? "Unfollow" : "Follow"}
                </button>
            </div>}
            <div className="inline-actions">
                <button className="button button-secondary" aria-pressed={connections === "followers"} type="button"
                    onClick={() => setConnections(connections === "followers" ? null : "followers")}>{author.followerCount} followers</button>
                <button className="button button-secondary" aria-pressed={connections === "following"} type="button"
                    onClick={() => setConnections(connections === "following" ? null : "following")}>{author.followingCount} following</button>
                <span>{author.postCount} stories</span>
            </div>
            {follow.isError && <p className="field-error" role="alert">{describeFailure(follow.error, "Could not update follow.")}</p>}
        </header>
        {connections && <section className="detail-section"><h2 className="section-title">{connections === "followers" ? "Followers" : "Following"}</h2>
            <Connections key={connections} id={id} viewerId={viewerId} direction={connections} />
        </section>}
        <section className="detail-section"><h2 className="section-title">Stories by {name(author)}</h2><PostFeed authorId={id} /></section>
    </>;
}

function ActivityList<T>({ kind, heading, row, itemKey }: {
    kind: "bookmarks" | "visits";
    heading: string;
    row: (item: T) => ReactNode;
    itemKey: (item: T) => string;
}) {
    const viewerId = useViewerId();
    const list = useInfiniteQuery({
        queryKey: [...activityKey(viewerId, kind), "list"],
        enabled: Boolean(viewerId),
        initialPageParam: 1,
        queryFn: ({ signal, pageParam }) => fetchPage<T>("/api/user/me/" + kind, pageParam, signal),
        getNextPageParam: nextPage,
    });
    if (!viewerId) return null;
    const items = list.data?.pages.flatMap(page => page.items) ?? [];
    return <section className="detail-section">
        <h2 className="section-title">{heading}</h2>
        {list.isPending && <p role="status">Loading…</p>}
        {list.isError && <FailureNotice retry={() => void list.refetch()}>Could not load this list.</FailureNotice>}
        {list.isSuccess && !items.length && <p className="lede">Nothing here yet.</p>}
        {items.length > 0 && <ul className="comment-list">{items.map(item => <li key={itemKey(item)}>{row(item)}</li>)}</ul>}
        {list.hasNextPage && <MoreButton busy={list.isFetchingNextPage} action={() => void list.fetchNextPage()} />}
    </section>;
}

function SavedStoryRow({ item }: { item: Saved }) {
    const viewerId = useViewerId();
    const client = useQueryClient();
    const remove = useMutation({
        mutationFn: () => request(postPath(item.post.id) + "/bookmark", { method: "DELETE" }),
        onSuccess: () => client.invalidateQueries({ queryKey: activityKey(viewerId, "bookmarks") }),
    });
    return <div className="saved-story-row">
        <div><Link className="text-link" href={"/posts/" + item.post.id}>{item.post.title}</Link>
            <small>{item.post.destination && <><PlaceName place={item.post.destination} /> · </>}Saved <LocalDate value={item.createdAt} /></small></div>
        <button type="button" className="button button-secondary" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove bookmark</button>
        {remove.isError && <p role="alert" className="field-error">{describeFailure(remove.error, "Could not remove bookmark.")}</p>}
    </div>;
}

export function SavedStories() {
    return <ActivityList<Saved> kind="bookmarks" heading="Bookmarked stories" itemKey={item => item.post.id}
        row={item => <SavedStoryRow item={item} />} />;
}

export function MyStories() {
    const viewerId = useViewerId();
    return viewerId ? <section className="detail-section"><h2 className="section-title">Your travel stories</h2><PostFeed authorId={viewerId} /></section> : null;
}

export function MyActivity() {
    return <>
        <SavedStories />
        <ActivityList<Visit> kind="visits" heading="Visited places" itemKey={item => item.destinationId}
            row={item => <><Link className="text-link" href={"/destinations/" + item.destinationId}><PlaceName place={item.destination} /></Link>
                {item.rating !== null && <span> · {item.rating}/5</span>}</>} />
    </>;
}

function VisitEditor({ destinationId, existing, disabled, save, remove }: {
    destinationId: string;
    existing?: Visit;
    disabled: boolean;
    save: (rating: number | null) => void;
    remove: () => void;
}) {
    const [rating, setRating] = useState(String(existing?.rating ?? ""));
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        save(rating === "" ? null : Number(rating));
    }
    return <form className="form-panel" onSubmit={submit}>
        <label className="field" htmlFor={"visit-rating-" + destinationId}>Visit score (optional)
            <select id={"visit-rating-" + destinationId} value={rating} disabled={disabled} onChange={event => setRating(event.target.value)}>
                <option value="">No rating</option>
                {[1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}/5</option>)}
            </select>
        </label>
        <div className="inline-actions">
            <button className="button button-secondary" type="submit" disabled={disabled}>{existing ? "Update visit" : "Mark visited"}</button>
            {existing && <button className="button button-secondary" type="button" disabled={disabled} onClick={remove}>Remove visit</button>}
        </div>
    </form>;
}

export function VisitControl({ destinationId }: { destinationId: string }) {
    const viewerId = useViewerId();
    const client = useQueryClient();
    const key = [...activityKey(viewerId, "visits"), "membership", destinationId];
    const state = useQuery({
        queryKey: key,
        enabled: Boolean(viewerId),
        queryFn: async ({ signal }) => (await findInPages<Visit>("/api/user/me/visits", item => item.destinationId === destinationId, signal)) ?? null,
    });
    const mutation = useMutation({
        mutationFn: (value: { rating: number | null } | "remove") => request(destinationPath(destinationId) + "/visit",
            value === "remove" ? { method: "DELETE" } : { method: "PUT", body: value }),
        onSuccess: async () => {
            await Promise.all([
                client.invalidateQueries({ queryKey: activityKey(viewerId, "visits") }),
                client.invalidateQueries({ queryKey: ["destinations"] }),
                client.invalidateQueries({ queryKey: ["account", viewerId, "destinations"] }),
                client.invalidateQueries({ queryKey: ["account", viewerId, "destination", destinationId] }),
                client.invalidateQueries({ queryKey: tasteKey(viewerId) }),
            ]);
        },
    });
    if (!viewerId) return null;
    if (state.isPending) return <p role="status">Loading visit status…</p>;
    if (state.isError) return <FailureNotice retry={() => void state.refetch()}>Could not check visit status.</FailureNotice>;

    return <section className="detail-section" aria-label="Your visit">
        <VisitEditor key={String(state.data?.rating ?? "") + ":" + Boolean(state.data)} destinationId={destinationId}
            existing={state.data ?? undefined} disabled={mutation.isPending}
            save={rating => mutation.mutate({ rating })} remove={() => mutation.mutate("remove")} />
        {mutation.isError && <p className="field-error" role="alert">{describeFailure(mutation.error, "Could not update your visit.")}</p>}
    </section>;
}
