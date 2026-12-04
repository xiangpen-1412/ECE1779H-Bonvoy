"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, MessageCircle, Mountain } from "lucide-react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/component/auth/auth-provider";
import { MatchBadge } from "@/features/taste/match-badge";
import type { TasteItem } from "@/features/taste/taste-api";
import { PlaceCountry, PlaceName } from "./place-name";
import { DestinationPhotoCredit, useDestinationCover, useVisiblePlacePhoto, type DestinationPhotoCandidate } from "./destination-photo";
import { describeFailure, postKey, refreshPosts, travelApi, type Destination, type Person, type Post } from "./travel-api";
import profileGrid from "./profile-story-grid.module.css";

export function useViewerId() {
    const { status, me } = useAuth();
    return status === "authenticated" ? me?.user.id ?? null : null;
}

export function PersonAvatar({ person }: { person: Person }) {
    return (
        <span className="avatar" aria-hidden="true">
            {(person.firstName ?? "").slice(0, 1).toUpperCase()}{(person.lastName ?? "").slice(0, 1).toUpperCase()}
        </span>
    );
}

export function LocalDate({ value }: { value: string }) {
    const formatted = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(value));
    return <time dateTime={value}>{formatted}</time>;
}

export function Picture({ src, alt, sizes = "(max-width: 660px) 100vw, 33vw", className = "destination-picture", commons, onError }: {
    src: string | null;
    alt: string;
    sizes?: string;
    className?: string;
    commons?: DestinationPhotoCandidate;
    onError?: () => void;
}) {
    return (
        <div className={className}>
            {!src && !commons?.decoded && <Mountain size={36} aria-hidden="true" />}
            {src && <Image src={src} alt={alt} fill sizes={sizes} unoptimized={/^https?:/.test(src)} onError={onError} />}
            {commons && <Image key={commons.src} src={commons.src} alt={commons.mapLabel ?? alt} fill sizes={sizes} unoptimized
                style={{ objectPosition: commons.objectPosition, objectFit: commons.mapLabel ? "contain" : undefined }}
                className={commons.decoded ? undefined : "destination-picture-pending"}
                crossOrigin="anonymous" referrerPolicy="no-referrer" aria-hidden={!commons.decoded || undefined}
                onLoad={event => {
                    const image = event.currentTarget;
                    void image.decode().then(() => {
                        if (!image.isConnected) return;
                        if (image.naturalWidth > 0) commons.onDecoded();
                        else commons.onError();
                    }, () => { if (image.isConnected) commons.onError(); });
                }}
                onError={commons.onError} />}
        </div>
    );
}

export function CardsLoading({ count = 3, label }: { count?: number; label: string }) {
    return <div className="destination-grid" role="status" aria-label={label}>
        {Array.from({ length: count }, (_, index) => <div key={index} className="skeleton-card" aria-hidden="true" />)}
    </div>;
}

export function FailureNotice({ children, retry }: { children: ReactNode; retry?: () => void }) {
    return <div className="empty-panel" role="alert">
        <p className="field-error">{children}</p>
        {retry && <button className="button button-secondary" type="button" onClick={retry}>Try again</button>}
    </div>;
}

export function MoreButton({ busy, action, label = "Load more" }: { busy: boolean; action: () => void; label?: string }) {
    return <div className="more-row">
        <button className="button button-secondary" type="button" disabled={busy} onClick={action}>{busy ? "Loading…" : label}</button>
    </div>;
}

export function DestinationCard({ destination, taste, discoverPhoto = false }: {
    destination: Destination; taste?: TasteItem; discoverPhoto?: boolean;
}) {
    const { ref, visible } = useVisiblePlacePhoto<HTMLElement>();
    const { online, src, commons, onError } = useDestinationCover(visible ? destination.id : undefined, destination.coverImagePath, discoverPhoto);
    const link = <Link className="destination-card" href={"/destinations/" + destination.id}>
        <Picture src={src} alt="" commons={commons} onError={onError} />
        <div>
            <PlaceCountry place={destination} />
            <h3><PlaceName place={destination} includeCountry={false} /></h3>
            {taste && <MatchBadge item={taste} showUnrated />}
        </div>
    </Link>;
    return discoverPhoto ? <article ref={ref}>{link}<DestinationPhotoCredit photo={online} /></article> : link;
}

export function LikeButton({ post }: { post: Post }) {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const pathname = usePathname();
    const queryClient = useQueryClient();
    const queryKey = ["account", viewerId, "liked", post.id];
    const like = useQuery({ queryKey, queryFn: ({ signal }) => travelApi.liked(post.id, signal), enabled: Boolean(viewerId) });
    const liked = like.data?.liked ?? false;
    const mutation = useMutation({
        mutationFn: () => travelApi.setLiked(post.id, !liked),
        onSuccess: async (state) => {
            queryClient.setQueryData(queryKey, state);
            await refreshPosts(queryClient);
        },
    });

    if (!viewerId) {
        const Icon = <><Heart size={17} aria-hidden="true" /> {post.likeCount}</>;
        if (status === "loading") return <button className="button button-secondary" type="button" disabled aria-label="Sign in to like this post">{Icon}</button>;
        return <Link className="button button-secondary" href={"/login?redirect=" + encodeURIComponent(pathname)} aria-label={"Sign in to like this post. " + post.likeCount + " likes"}>{Icon}</Link>;
    }

    return <>
        <button className={"button button-secondary" + (liked ? " liked" : "")} type="button" aria-pressed={liked}
            aria-label={post.likeCount + " likes"} disabled={!like.data || mutation.isPending} onClick={() => mutation.mutate()}>
            <Heart size={17} fill={liked ? "currentColor" : "none"} aria-hidden="true" /> {post.likeCount}
        </button>
        {like.isError && <button type="button" className="text-link" onClick={() => void like.refetch()}>Retry like status</button>}
        {mutation.isError && <span className="field-error" role="alert">{describeFailure(mutation.error, "Could not update your like.")}</span>}
    </>;
}

export function usePostImage(postId: string, image: Post["image"]) {
    const viewerId = useViewerId();
    return useQuery({
        queryKey: ["account", viewerId, "post-image", postId],
        queryFn: ({ signal }) => travelApi.imageUrl(postId, signal),
        enabled: Boolean(viewerId && image),
        staleTime: 4 * 60_000,
        refetchInterval: 4 * 60_000,
    });
}

function PostCard({ post, compact = false }: { post: Post; compact?: boolean }) {
    const href = "/posts/" + post.id;
    const image = usePostImage(post.id, post.image);

    if (compact) return <article className={profileGrid.card}>
        <Link className={profileGrid.link} href={href}
            aria-label={`Read ${post.title}. ${post.likeCount} ${post.likeCount === 1 ? "like" : "likes"}.`}>
            <Picture className={profileGrid.picture} src={image.data?.url ?? post.destination?.coverImagePath ?? null}
                alt="" sizes="(max-width: 660px) 50vw, 33vw" />
            <div className={profileGrid.caption}>
                <h3 className={profileGrid.title}>{post.title}</h3>
                <span className={profileGrid.likes} aria-hidden="true"><Heart size={14} />{post.likeCount}</span>
            </div>
        </Link>
    </article>;

    return <article className="post-card">
        <Link href={href} aria-label={"Read " + post.title}>
            <Picture className="post-picture" src={image.data?.url ?? post.destination?.coverImagePath ?? null}
                alt="" sizes="(max-width: 660px) 100vw, 50vw" />
        </Link>
        <div className="post-card-content">
            <div className="post-meta">
                <PersonAvatar person={post.author} />
                <Link href={"/authors/" + post.author.id}>{[post.author.firstName, post.author.lastName].filter(Boolean).join(" ") || "Traveler"}</Link>
                <LocalDate value={post.createdAt} />
            </div>
            <h3><Link href={href}>{post.title}</Link></h3>
            <p className="post-card-caption">{post.caption}</p>
            <div className="post-actions">
                <LikeButton post={post} />
                <Link href={href + "#comments"} className="button button-secondary" aria-label="Open comments">
                    <MessageCircle size={17} aria-hidden="true" />
                </Link>
            </div>
        </div>
    </article>;
}

export function PostFeed({ destinationId, authorId, q, tag, limit = 12, layout = "journal" }: {
    destinationId?: string; authorId?: string; q?: string; tag?: string; limit?: number; layout?: "journal" | "profile";
}) {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const posts = useInfiniteQuery({
        queryKey: [...postKey(viewerId, "feed"), destinationId ?? null, authorId ?? null, q ?? null, tag ?? null, limit],
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => travelApi.posts({ destinationId, authorId, q, tag, limit, cursor: pageParam }, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
        enabled: Boolean(viewerId),
    });
    const list = posts.data?.pages.flatMap(page => page.items) ?? [];
    const compact = layout === "profile";
    const loading = compact ? <div className={profileGrid.grid} role="status" aria-label="Loading travel stories">
        {Array.from({ length: 3 }, (_, index) => <div key={index} className={`skeleton-card ${profileGrid.placeholder}`} aria-hidden="true" />)}
    </div> : <CardsLoading count={2} label="Loading travel stories" />;

    if (status === "loading") return loading;
    if (!viewerId) return <div className="empty-panel"><Link className="text-link" href="/login">Sign in to see travel stories</Link></div>;
    if (posts.isPending) return loading;
    if (posts.isError && !posts.data) return <FailureNotice retry={() => void posts.refetch()}>Travel stories couldn’t be loaded.</FailureNotice>;
    if (!list.length) return <div className="empty-panel">
        <p>{compact ? "No stories yet." : "No stories match this view."}</p>
        {(!compact || authorId === viewerId) &&
            <Link className="button button-primary" href={destinationId ? "/posts/new?destination=" + encodeURIComponent(destinationId) : "/posts/new"}>Write a post</Link>}
    </div>;

    return <>
        <div className={compact ? profileGrid.grid : "journal-grid"}>{list.map(post => <PostCard key={post.id} post={post} compact={compact} />)}</div>
        {posts.isFetchNextPageError && <FailureNotice>Could not load more stories.</FailureNotice>}
        {posts.hasNextPage && <MoreButton busy={posts.isFetchingNextPage} action={() => void posts.fetchNextPage()} />}
    </>;
}
