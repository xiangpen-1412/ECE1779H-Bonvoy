"use client";

import type { FormEvent } from "react";
import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PostSharing } from "./post-sharing";
import { PlaceCountry, PlaceName } from "./place-name";
import { PenLine, Trash2 } from "lucide-react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/component/auth/auth-provider";
import { VisitControl, BookmarkButton } from "./social-actions";
import { isApiError } from "@/lib/api/api-erros";
import { describeFailure, postKey, refreshPosts, travelApi, type Post } from "./travel-api";
import { CardsLoading, FailureNotice, LikeButton, LocalDate, MoreButton, PersonAvatar, Picture, usePostImage, useViewerId } from "./travel-ui";

function AdditionalPhoto({ postId, imageId, index }: { postId: string; imageId: string; index: number }) {
    const viewerId = useViewerId();
    const image = useQuery({
        queryKey: ["account", viewerId, "post-image", postId, imageId],
        queryFn: ({ signal }) => travelApi.additionalImageUrl(postId, imageId, signal),
        enabled: Boolean(viewerId), staleTime: 4 * 60_000, refetchInterval: 4 * 60_000,
    });
    if (image.isError) return <FailureNotice retry={() => void image.refetch()}>Could not load photo {index}.</FailureNotice>;
    return image.data?.url ? <Image className="story-photo" src={image.data.url} alt={"Story photo " + index} width={1600} height={900} unoptimized /> : <p role="status">Loading photo {index}.</p>;
}

function PostOwnerActions({ post }: { post: Post }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = "delete-post-title";
    const router = useRouter();
    const client = useQueryClient();
    const remove = useMutation({
        mutationFn: () => travelApi.deletePost(post.id),
        onSuccess: () => {
            dialog.current?.close();
            void refreshPosts(client);
            router.replace(post.destination ? "/destinations/" + post.destination.id : "/");
        },
    });

    return <>
        <Link className="button button-secondary" href={"/posts/" + post.id + "/edit"}><PenLine size={16} aria-hidden="true" /> Edit</Link>
        <button className="button button-secondary" type="button" onClick={() => { remove.reset(); dialog.current?.showModal(); }}>
            <Trash2 size={16} aria-hidden="true" /> Delete
        </button>
        <dialog ref={dialog} aria-labelledby={titleId}>
            <h2 className="section-title" id={titleId}>Delete this post?</h2>
            <p>Its photo, comments, and likes will be removed.</p>
            {remove.isError && <p role="alert" className="field-error">{describeFailure(remove.error, "Could not delete this post.")}</p>}
            <div className="inline-actions">
                <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Cancel</button>
                <button className="button button-danger" type="button" disabled={remove.isPending} onClick={() => remove.mutate()}>
                    {remove.isPending ? "Deleting…" : "Delete post"}
                </button>
            </div>
        </dialog>
    </>;
}

function Comments({ id, viewerId }: { id: string; viewerId: string | null }) {
    const client = useQueryClient();
    const [body, setBody] = useState("");
    const queryKey = ["account", viewerId, "comments", id];
    const list = useInfiniteQuery({
        queryKey,
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => travelApi.comments(id, pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
    });
    const sync = () => Promise.all([client.invalidateQueries({ queryKey }), refreshPosts(client)]);
    const add = useMutation({
        mutationFn: (value: string) => travelApi.addComment(id, value),
        onSuccess: async () => {
            setBody("");
            await sync();
        },
    });
    const remove = useMutation({ mutationFn: (commentId: string) => travelApi.deleteComment(commentId), onSuccess: sync });
    const comments = list.data?.pages.flatMap(page => page.items) ?? [];

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (body.trim() && !add.isPending) add.mutate(body.trim());
    }

    return <section className="detail-section" id="comments" aria-labelledby="comment-title">
        <h2 className="section-title" id="comment-title">Comments</h2>
        {list.isPending && <p role="status">Loading comments…</p>}
        {list.isError && !list.data && <FailureNotice retry={() => void list.refetch()}>Could not load comments.</FailureNotice>}
        {list.isSuccess && comments.length === 0 && <p className="lede">Be the first to comment.</p>}
        {comments.length > 0 && <ul className="comment-list">
            {comments.map(comment => <li key={comment.id} className="comment-line">
                <PersonAvatar person={comment.author} />
                <div className="comment-copy">
                    <div className="post-meta"><strong>{comment.author.firstName} {comment.author.lastName}</strong><LocalDate value={comment.createdAt} /></div>
                    <p>{comment.body}</p>
                </div>
                {viewerId === comment.author.id && <button className="button button-secondary button-icon" type="button" aria-label="Delete your comment" disabled={remove.isPending} onClick={() => remove.mutate(comment.id)}><Trash2 size={16} aria-hidden="true" /></button>}
            </li>)}
        </ul>}
        {list.isFetchNextPageError && <FailureNotice>Could not load more comments.</FailureNotice>}
        {list.hasNextPage && <MoreButton busy={list.isFetchingNextPage} action={() => void list.fetchNextPage()} />}
        {remove.isError && <p className="field-error" role="alert">{describeFailure(remove.error, "Could not delete your comment.")}</p>}
        {viewerId ? <form className="content-panel" onSubmit={submit}>
            <label className="field">Add a comment
                <textarea required value={body} maxLength={1000} onChange={event => setBody(event.target.value)} />
            </label>
            {add.isError && <p className="field-error" role="alert">{describeFailure(add.error, "Could not add your comment.")}</p>}
            <div><button className="button button-primary" type="submit" disabled={!body.trim() || add.isPending}>{add.isPending ? "Posting…" : "Post comment"}</button></div>
        </form> : <p><Link className="text-link" href={"/login?redirect=" + encodeURIComponent("/posts/" + id + "#comments")}>Sign in to comment</Link></p>}
    </section>;
}

export function PostDetail({ id }: { id: string }) {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const result = useQuery({
        queryKey: postKey(viewerId, "detail", id),
        queryFn: ({ signal }) => travelApi.post(id, signal),
        enabled: Boolean(viewerId),
    });

    const image = usePostImage(id, result.data?.image ?? null);
    if (!viewerId && status !== "loading") return <div className="empty-panel"><Link className="text-link" href={"/login?redirect=" + encodeURIComponent("/posts/" + id)}>Sign in to read this story</Link></div>;
    if (result.isPending) return <CardsLoading count={1} label="Loading story" />;
    if (result.isError) return isApiError(result.error) && result.error.status === 404
        ? <div className="empty-panel"><p>This story is no longer available.</p><Link className="text-link" href="/">Back to the journal</Link></div>
        : <FailureNotice retry={() => void result.refetch()}>Could not load this story.</FailureNotice>;

    const post = result.data;
    const owner = viewerId === post.author.id;

    return <article>
        <header className="page-heading">
            {post.destination && <><PlaceCountry place={post.destination} />
                <Link className="text-link" href={"/destinations/" + post.destination.id}>Explore <PlaceName place={post.destination} includeCountry={false} /></Link></>}
            <h1 className="editorial-title">{post.title}</h1>
            <div className="post-meta"><PersonAvatar person={post.author} /><Link href={"/authors/" + post.author.id}>{[post.author.firstName, post.author.lastName].filter(Boolean).join(" ") || "Traveler"}</Link><LocalDate value={post.createdAt} /></div>
        </header>
        {image.data?.url
            ? <Image className="story-photo" src={image.data.url} alt="Photo shared with the story" width={1600} height={900} unoptimized />
            : post.destination?.coverImagePath && <Picture src={post.destination.coverImagePath} alt={post.destination.name} sizes="(max-width: 660px) 100vw, 920px" />}
        {image.isError && <FailureNotice retry={() => void image.refetch()}>Could not load this photo.</FailureNotice>}
        {post.photos?.map((photo, index) => <AdditionalPhoto key={photo.id} postId={id} imageId={photo.id} index={index + 2} />)}
        <p className="detail-caption">{post.caption}</p>
        {post.tags.length > 0 && <div className="chips" style={{ marginTop: ".9rem" }}>{post.tags.map(tag => <Link className="chip" key={tag} href={"/explore?postTag=" + encodeURIComponent(tag)}>{tag}</Link>)}</div>}
        <div className="post-actions">
            <LikeButton post={post} />
            <BookmarkButton postId={post.id} />
            {owner && <PostOwnerActions post={post} />}
        </div>
        {post.destination && <section className="detail-section"><h2 className="section-title">Rate your visit to <PlaceName place={post.destination} /></h2><VisitControl destinationId={post.destination.id} /></section>}
        <PostSharing post={post} />
        <Comments key={viewerId ?? "guest"} id={id} viewerId={viewerId} />
    </article>;
}
