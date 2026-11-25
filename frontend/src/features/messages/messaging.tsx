"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageCircle, Send } from "lucide-react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { describeFailure, postKey, travelApi } from "@/features/travel/travel-api";
import { FailureNotice, LocalDate, MoreButton, PersonAvatar, useViewerId } from "@/features/travel/travel-ui";
import { isApiError } from "@/lib/api/api-erros";
import { conversationApi, inboxKey, type Message } from "./conversation-api";
import { subscribeToConversationEvents } from "./conversation-stream";

type StreamStatus = "connecting" | "connected" | "reconnecting";

function StreamState({ accountId }: { accountId: string }) {
    const client = useQueryClient();
    const [status, setStatus] = useState<StreamStatus>("connecting");

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unsubscribe = subscribeToConversationEvents(() => {
            clearTimeout(timer);
            timer = setTimeout(() => void client.invalidateQueries({ queryKey: inboxKey(accountId) }), 90);
        }, setStatus);
        return () => { clearTimeout(timer); unsubscribe(); };
    }, [accountId, client]);

    const label = { connecting: "Connecting", connected: "Live", reconnecting: "Reconnecting" }[status];
    return <span className={"stream-state stream-" + status} role="status"><span aria-hidden="true" />{label}</span>;
}

function Inbox({ accountId }: { accountId: string }) {
    const pathname = usePathname();
    const inbox = useInfiniteQuery({
        queryKey: [...inboxKey(accountId), "inbox"],
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => conversationApi.list(pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
    });
    const byId = new Map(inbox.data?.pages.flatMap(page => page.items.map(item => [item.id, item] as const)));
    const conversations = [...byId.values()];

    return <aside className="mail-inbox" aria-label="Conversations">
        <div className="mail-inbox-header"><h2>Inbox</h2><StreamState accountId={accountId} /></div>
        {inbox.isPending && <p className="mail-placeholder" role="status">Loading conversations…</p>}
        {inbox.isError && !inbox.data && <FailureNotice retry={() => void inbox.refetch()}>Could not load conversations.</FailureNotice>}
        {inbox.isSuccess && conversations.length === 0 && <p className="mail-placeholder">No conversations yet. Start one from any traveler’s story.</p>}
        <ul>
            {conversations.map(conversation => {
                const href = "/messages/" + conversation.id;
                return <li key={conversation.id}>
                    <Link className="conversation-link" href={href} aria-current={pathname === href ? "page" : undefined}>
                        <PersonAvatar person={conversation.participant} />
                        <div>
                            <strong>{conversation.participant.firstName} {conversation.participant.lastName}</strong>
                            <p>{conversation.lastMessage?.body ?? "Start a conversation"}</p>
                        </div>
                    </Link>
                </li>;
            })}
        </ul>
        {inbox.isFetchNextPageError && <FailureNotice>Could not load more conversations.</FailureNotice>}
        {inbox.hasNextPage && <MoreButton busy={inbox.isFetchingNextPage} action={() => void inbox.fetchNextPage()} />}
    </aside>;
}

export function MessagingFrame({ children }: { children: ReactNode }) {
    const accountId = useViewerId();
    const pathname = usePathname();

    if (!accountId) return null;
    return <div className="shell page-section">
        <header className="page-heading">
            <h1 className="editorial-title">Messages</h1>
        </header>
        <div className={"mailbox" + (pathname !== "/messages" ? " has-thread" : "")} key={accountId}>
            <Inbox accountId={accountId} />
            <section className="mail-content" aria-label="Selected conversation">{children}</section>
        </div>
    </div>;
}

function MessageInput({ onSend }: { onSend: (body: string, id: string) => Promise<unknown> }) {
    const [body, setBody] = useState("");
    const last = useRef<{ body: string; id: string } | null>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const mutation = useMutation({
        mutationFn: ({ body, id }: { body: string; id: string }) => onSend(body, id),
        onSuccess: () => { setBody(""); last.current = null; },
        onSettled: () => setTimeout(() => input.current?.focus(), 0),
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const value = body.trim();
        if (!value || mutation.isPending) return;
        if (last.current?.body !== value) last.current = { body: value, id: crypto.randomUUID() };
        mutation.mutate(last.current);
    }

    return <form className="message-form" onSubmit={submit}>
        <label className="field">Message
            <textarea ref={input} value={body} onChange={event => setBody(event.target.value)} required maxLength={2000} rows={2}
                placeholder="Write a message…" readOnly={mutation.isPending} />
        </label>
        <button className="button button-primary" type="submit" disabled={!body.trim() || mutation.isPending}>
            <Send size={16} aria-hidden="true" /> {mutation.isPending ? "Sending…" : "Send"}
        </button>
        {mutation.isError && <p className="field-error" role="alert">{describeFailure(mutation.error, "Could not send your message. Try again.")}</p>}
    </form>;
}

function FirstMessage({ postId, accountId }: { postId: string; accountId: string }) {
    const router = useRouter();
    const queryClient = useQueryClient();
    const result = useQuery({
        queryKey: postKey(accountId, "detail", postId),
        queryFn: ({ signal }) => travelApi.post(postId, signal),
    });

    if (result.isPending) return <div className="mail-compose mail-placeholder" role="status">Loading traveler…</div>;
    if (result.isError) return <div className="mail-compose mail-placeholder"><FailureNotice retry={() => void result.refetch()}>Could not find the traveler for this story.</FailureNotice><Link href="/messages" className="text-link">Back to inbox</Link></div>;
    const { author } = result.data;
    if (author.id === accountId) return <div className="mail-compose mail-placeholder"><p>Choose another traveler to start a conversation.</p><Link className="text-link" href="/messages">Back to inbox</Link></div>;

    return <div className="mail-compose">
        <header className="mail-thread-header"><PersonAvatar person={author} />
            <div><h2>Message {author.firstName} {author.lastName}</h2><Link className="text-link" href="/messages">Back to inbox</Link></div>
        </header>
        <MessageInput onSend={async (body, clientMessageId) => {
            const sent = await conversationApi.start(author.id, { body, clientMessageId });
            if (sent.conversationId) {
                void queryClient.invalidateQueries({ queryKey: inboxKey(accountId) });
                router.replace("/messages/" + sent.conversationId);
            }
        }} />
    </div>;
}

export function InboxHome() {
    const accountId = useViewerId();
    const params = useSearchParams();
    const from = params.get("from");
    return from && accountId ? <FirstMessage key={from} postId={from} accountId={accountId} /> : <div className="mail-empty">
        <MessageCircle size={31} aria-hidden="true" />
        <p>Choose a conversation or message someone from a travel story.</p>
        <Link className="text-link" href="/#journal-title">Browse stories</Link>
    </div>;
}

function MessageThreadContent({ id, accountId }: { id: string; accountId: string }) {
    const client = useQueryClient();
    const scroller = useRef<HTMLDivElement>(null);
    const nearBottom = useRef(true);
    const conversation = useQuery({
        queryKey: [...inboxKey(accountId), "detail", id],
        queryFn: ({ signal }) => conversationApi.find(id, signal),
    });
    const history = useInfiniteQuery({
        queryKey: [...inboxKey(accountId), "messages", id],
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => conversationApi.messages(id, pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
        enabled: conversation.isSuccess,
    });
    const byId = new Map<string, Message>(history.data?.pages.flatMap(page => page.items.map(item => [item.id, item] as const)));
    const chronological = [...byId.values()].reverse();
    const lastId = chronological.at(-1)?.id;

    useEffect(() => {
        if (scroller.current && nearBottom.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    }, [lastId]);

    if (conversation.isPending) return <p className="mail-placeholder" role="status">Loading conversation…</p>;
    if (conversation.isError) return <div className="mail-placeholder">
        {isApiError(conversation.error) && conversation.error.status === 404
            ? <p>This conversation is unavailable.</p>
            : <FailureNotice retry={() => void conversation.refetch()}>Could not load this conversation.</FailureNotice>}
        <Link href="/messages" className="text-link">Back to inbox</Link>
    </div>;

    const author = conversation.data.participant;

    async function loadOlder() {
        const before = scroller.current?.scrollHeight ?? 0;
        const top = scroller.current?.scrollTop ?? 0;
        await history.fetchNextPage();
        requestAnimationFrame(() => {
            if (scroller.current) scroller.current.scrollTop = top + scroller.current.scrollHeight - before;
        });
    }

    return <div className="mail-thread">
        <header className="mail-thread-header">
            <PersonAvatar person={author} />
            <div><h2>{author.firstName} {author.lastName}</h2><Link className="text-link thread-back" href="/messages">Back to inbox</Link></div>
        </header>
        <div className="message-history" ref={scroller} onScroll={event => {
            const node = event.currentTarget;
            nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
        }}>
            {history.isPending && <p role="status">Loading messages…</p>}
            {history.isError && !history.data && <FailureNotice retry={() => void history.refetch()}>Could not load messages.</FailureNotice>}
            {history.isFetchNextPageError && <FailureNotice>Could not load older messages.</FailureNotice>}
            {history.hasNextPage && <MoreButton busy={history.isFetchingNextPage} action={() => void loadOlder()} label="Load older messages" />}
            <ol className="message-list" aria-label="Message history" aria-live="polite">
                {chronological.map(message => {
                    const mine = message.senderId === accountId;
                    return <li className={"message-row" + (mine ? " sent" : "")} key={message.id}>
                        <div className="message-bubble">
                            <span className="sr-only">{mine ? "You" : author.firstName}: </span>
                            <p>{message.body}</p>
                            <LocalDate value={message.createdAt} />
                        </div>
                    </li>;
                })}
            </ol>
        </div>
        <MessageInput onSend={async (body, clientMessageId) => {
            await conversationApi.send(id, { body, clientMessageId });
            nearBottom.current = true;
            await client.invalidateQueries({ queryKey: inboxKey(accountId) });
        }} />
    </div>;
}

export function MessageThread({ id }: { id: string }) {
    const accountId = useViewerId();
    return accountId ? <MessageThreadContent id={id} accountId={accountId} key={accountId + id} /> : null;
}
