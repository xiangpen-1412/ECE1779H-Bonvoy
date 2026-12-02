"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageCircle, Send } from "lucide-react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { circleApi, circleKeys } from "@/features/circles/circle-api";
import { describeFailure, type Page, type Person } from "@/features/travel/travel-api";
import { FailureNotice, LocalDate, MoreButton, PersonAvatar, useViewerId } from "@/features/travel/travel-ui";
import { isApiError } from "@/lib/api/api-erros";
import { request } from "@/lib/request/request";
import { conversationApi, inboxKey, type Conversation, type Message } from "./conversation-api";
import { useConversationPoll } from "./conversation-poll";
import { composeMessagePath, messagesPath, messageThreadPath } from "./message-paths";

const queryOptions = { staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
const conversationWithKey = (accountId: string, recipientId: string) => [...inboxKey(accountId), "with", recipientId];

function personName(person: Person) {
    return [person.firstName, person.lastName].filter(Boolean).join(" ") || "Traveler";
}

function FriendList({ accountId, recipientId }: { accountId: string; recipientId: string | null }) {
    const friends = useQuery({
        queryKey: circleKeys.friends(accountId),
        queryFn: ({ signal }) => circleApi.friends(signal),
    });
    const accepted = friends.data?.accepted;

    return <section className="mail-friends" aria-labelledby="mail-friends-title">
        <div className="mail-inbox-header"><h2 id="mail-friends-title">Friends</h2></div>
        {friends.isPending && <p className="mail-placeholder" role="status">Loading friends…</p>}
        {friends.isError && !accepted && <div className="mail-placeholder">
            <FailureNotice retry={() => void friends.refetch()}>Could not load your friends.</FailureNotice>
        </div>}
        {accepted?.length === 0 && <div className="mail-placeholder">
            <p>Your accepted friends will appear here.</p>
            <Link className="text-link" href="/circles">Go to Circles</Link>
        </div>}
        {accepted && accepted.length > 0 && <ul>
            {accepted.map(person => <li key={person.id}>
                <Link className="conversation-link" href={composeMessagePath(person.id)}
                    aria-current={recipientId === person.id ? "page" : undefined}>
                    <PersonAvatar person={person} />
                    <strong>{personName(person)}</strong>
                </Link>
            </li>)}
        </ul>}
    </section>;
}

function Inbox({ accountId, recipientId }: { accountId: string; recipientId: string | null }) {
    const pathname = usePathname();
    const [recent, setRecent] = useState<{ items: Conversation[]; total: number } | null>(null);
    const inbox = useInfiniteQuery({
        ...queryOptions,
        queryKey: [...inboxKey(accountId), "inbox"],
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => conversationApi.list(pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
    });
    const poll = useConversationPoll(Boolean(inbox.data), async signal => {
        const page = await conversationApi.list(null, signal);
        signal.throwIfAborted();
        setRecent(current => {
            const byId = new Map(current?.items.map(item => [item.id, item]));
            for (const item of page.items) byId.set(item.id, item);
            return { items: [...byId.values()], total: page.total };
        });
    });

    // A thread can move onto the first page while an older page is being loaded.
    const byId = new Map<string, Conversation>();
    for (const item of [...recent?.items ?? [], ...inbox.data?.pages.flatMap(page => page.items) ?? []]) {
        if ((byId.get(item.id)?.lastMessageAt ?? "") < item.lastMessageAt) byId.set(item.id, item);
    }
    const conversations = [...byId.values()].sort((a, b) =>
        b.lastMessageAt.localeCompare(a.lastMessageAt) || b.id.localeCompare(a.id),
    );

    // If the inbox grew after its original cursor ran out, start paging from
    // the new first page on demand.
    const needsNewCursor = recent !== null && conversations.length < recent.total;
    async function loadMore() {
        if (!inbox.hasNextPage) {
            const refreshed = await inbox.refetch();
            if (!refreshed.data?.pages.at(-1)?.nextCursor) return;
        }
        await inbox.fetchNextPage();
    }

    return <aside className="mail-inbox" aria-label="Inbox and friends">
        <div className="mail-inbox-header"><h2>Inbox</h2></div>
        {inbox.isPending && <p className="mail-placeholder" role="status">Loading conversations…</p>}
        {inbox.isError && !inbox.data && <FailureNotice retry={() => void inbox.refetch()}>Could not load conversations.</FailureNotice>}
        {poll.error !== null && <FailureNotice retry={poll.refresh}>Could not check for new conversations.</FailureNotice>}
        {inbox.isSuccess && conversations.length === 0 && <p className="mail-placeholder">No conversations yet.</p>}
        <ul>
            {conversations.map(conversation => {
                const href = messageThreadPath(conversation.id);
                return <li key={conversation.id}>
                    <Link className="conversation-link" href={href} aria-current={pathname === href ? "page" : undefined}>
                        <PersonAvatar person={conversation.participant} />
                        <div>
                            <strong>{personName(conversation.participant)}</strong>
                            <p>{conversation.lastMessage?.body ?? "Start a conversation"}</p>
                        </div>
                    </Link>
                </li>;
            })}
        </ul>
        {inbox.isFetchNextPageError && <FailureNotice>Could not load more conversations.</FailureNotice>}
        {(inbox.hasNextPage || needsNewCursor) && <MoreButton busy={inbox.isFetching} action={() => void loadMore()} />}
        <FriendList accountId={accountId} recipientId={recipientId} />
    </aside>;
}

export function MessagingFrame({ children }: { children: ReactNode }) {
    const accountId = useViewerId();
    const pathname = usePathname();
    const recipientId = useSearchParams().get("to")?.toLowerCase() ?? null;

    if (!accountId) return null;
    const hasThread = pathname !== messagesPath || Boolean(recipientId);

    return <div className="shell page-section">
        <header className="page-heading"><h1 className="editorial-title">Messages</h1></header>
        <div className={"mailbox" + (hasThread ? " has-thread" : "")} key={accountId}>
            <Inbox accountId={accountId} recipientId={recipientId} />
            <section className="mail-content" aria-label="Selected conversation">{children}</section>
        </div>
    </div>;
}

function clientMessageId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

type SendInput = { body: string; id: string; controller: AbortController };

function MessageInput({ onSend }: { onSend: (body: string, id: string, signal: AbortSignal) => Promise<void> }) {
    const [body, setBody] = useState("");
    const last = useRef<{ body: string; id: string } | null>(null);
    const pending = useRef<AbortController | null>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const mutation = useMutation({
        mutationFn: ({ body, id, controller }: SendInput) => onSend(body, id, controller.signal),
        onSuccess: () => { setBody(""); last.current = null; },
        onSettled: () => {
            pending.current = null;
            input.current?.focus();
        },
    });

    useEffect(() => () => pending.current?.abort(), []);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const value = body.trim();
        if (!value || pending.current) return;
        if (last.current?.body !== value) last.current = { body: value, id: clientMessageId() };
        const controller = new AbortController();
        pending.current = controller;
        mutation.mutate({ ...last.current, controller });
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

function FirstMessage({ recipientId, accountId }: { recipientId: string; accountId: string }) {
    const client = useQueryClient();
    const recipient = useQuery({
        queryKey: ["account", accountId, "author", recipientId],
        queryFn: ({ signal }) => request<Person>("/api/user/" + encodeURIComponent(recipientId), { signal }),
    });

    if (recipient.isPending) return <div className="mail-compose mail-placeholder" role="status">Loading traveler…</div>;
    if (recipient.isError) return <div className="mail-compose mail-placeholder">
        <FailureNotice retry={() => void recipient.refetch()}>Could not load this traveler.</FailureNotice>
        <Link href={messagesPath} className="text-link">Back to inbox</Link>
    </div>;

    const person = recipient.data;
    return <div className="mail-compose">
        <header className="mail-thread-header"><PersonAvatar person={person} />
            <div><h2>Message {personName(person)}</h2><Link className="text-link" href={messagesPath}>Back to inbox</Link></div>
        </header>
        <MessageInput onSend={async (body, clientMessageId, signal) => {
            const sent = await conversationApi.start(person.id, { body, clientMessageId }, signal);
            signal.throwIfAborted();
            client.setQueryData(conversationWithKey(accountId, recipientId), { conversationId: sent.conversationId });
            void client.invalidateQueries({ queryKey: [...inboxKey(accountId), "inbox"] });
        }} />
    </div>;
}

function RecipientConversation({ recipientId, accountId }: { recipientId: string; accountId: string }) {
    const router = useRouter();
    const isSelf = recipientId === accountId || recipientId === "me";
    const existing = useQuery({
        ...queryOptions,
        queryKey: conversationWithKey(accountId, recipientId),
        queryFn: ({ signal }) => conversationApi.findWith(recipientId, signal),
        enabled: !isSelf,
        staleTime: 0,
    });
    const conversationId = existing.data?.conversationId;

    useEffect(() => {
        if (conversationId) router.replace(messageThreadPath(conversationId));
    }, [conversationId, router]);

    if (isSelf) return <div className="mail-placeholder">
        <p>Choose another traveler to start a conversation.</p><Link className="text-link" href={messagesPath}>Back to inbox</Link>
    </div>;
    if (existing.isError) return <div className="mail-placeholder">
        <FailureNotice retry={() => void existing.refetch()}>Could not open this conversation.</FailureNotice>
        <Link className="text-link" href={messagesPath}>Back to inbox</Link>
    </div>;
    if (existing.isPending || (existing.isFetching && !existing.isFetchedAfterMount) || conversationId) {
        return <p className="mail-placeholder" role="status">Loading conversation…</p>;
    }
    return <FirstMessage recipientId={recipientId} accountId={accountId} />;
}

export function InboxHome() {
    const accountId = useViewerId();
    const recipientId = useSearchParams().get("to")?.toLowerCase();

    if (recipientId && accountId) return <RecipientConversation key={recipientId} recipientId={recipientId} accountId={accountId} />;
    return <div className="mail-empty">
        <MessageCircle size={31} aria-hidden="true" />
        <p>Choose a conversation or select a friend to send a message.</p>
    </div>;
}

function MessageThreadContent({ id, accountId }: { id: string; accountId: string }) {
    const client = useQueryClient();
    const scroller = useRef<HTMLDivElement>(null);
    const nearBottom = useRef(true);
    const historyKey = [...inboxKey(accountId), "messages", id];
    type History = InfiniteData<Page<Message>, string | null>;
    const conversation = useQuery({
        ...queryOptions,
        queryKey: [...inboxKey(accountId), "detail", id],
        queryFn: ({ signal }) => conversationApi.find(id, signal),
    });
    const history = useInfiniteQuery({
        ...queryOptions,
        queryKey: historyKey,
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => conversationApi.messages(id, pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
        enabled: conversation.isSuccess,
    });

    const poll = useConversationPoll(Boolean(history.data), async signal => {
        let after = client.getQueryData<History>(historyKey)?.pages[0]?.items[0]?.id ?? null;
        while (after) {
            const page = await conversationApi.messagesAfter(id, after, signal);
            signal.throwIfAborted();
            // A history request holds an older snapshot of the same cache entry.
            // Leave the cursor unchanged when that request is still in flight.
            if (client.isFetching({ queryKey: historyKey, exact: true })) return;
            if (page.items.length) {
                client.setQueryData<History>(historyKey, current => {
                    if (!current) return current;
                    const [first, ...rest] = current.pages;
                    const items = [...page.items].reverse().concat(first.items);
                    return { ...current, pages: [{ ...first, items, total: page.total }, ...rest] };
                });
            }
            after = page.nextCursor;
        }
    });

    const chronological = history.data?.pages.flatMap(page => page.items).reverse() ?? [];
    const lastId = chronological.at(-1)?.id;

    useEffect(() => {
        if (scroller.current && nearBottom.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    }, [lastId]);

    if (conversation.isPending) return <p className="mail-placeholder" role="status">Loading conversation…</p>;
    const unavailable = [conversation.error, history.error, poll.error].some(error => isApiError(error) && error.status === 404);
    if (unavailable || conversation.isError) return <div className="mail-placeholder">
        {unavailable ? <p>This conversation is unavailable.</p>
            : <FailureNotice retry={() => void conversation.refetch()}>Could not load this conversation.</FailureNotice>}
        <Link href={messagesPath} className="text-link">Back to inbox</Link>
    </div>;

    const person = conversation.data.participant;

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
            <PersonAvatar person={person} />
            <div><h2>{personName(person)}</h2><Link className="text-link thread-back" href={messagesPath}>Back to inbox</Link></div>
        </header>
        <div className="message-history" ref={scroller} onScroll={event => {
            const node = event.currentTarget;
            nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
        }}>
            {history.isPending && <p role="status">Loading messages…</p>}
            {history.isError && !history.data && <FailureNotice retry={() => void history.refetch()}>Could not load messages.</FailureNotice>}
            {history.isFetchNextPageError && <FailureNotice>Could not load older messages.</FailureNotice>}
            {poll.error !== null && <FailureNotice retry={poll.refresh}>Could not check for new messages.</FailureNotice>}
            {history.hasNextPage && <MoreButton busy={history.isFetchingNextPage} action={() => void loadOlder()} label="Load older messages" />}
            <ol className="message-list" aria-label="Message history" aria-live="polite">
                {chronological.map(message => {
                    const mine = message.senderId === accountId;
                    return <li className={"message-row" + (mine ? " sent" : "")} key={message.id}>
                        <div className="message-bubble">
                            <span className="sr-only">{mine ? "You" : personName(person)}: </span>
                            <p>{message.body}</p>
                            <LocalDate value={message.createdAt} />
                        </div>
                    </li>;
                })}
            </ol>
        </div>
        {history.data && <MessageInput onSend={async (body, clientMessageId, signal) => {
            await conversationApi.send(id, { body, clientMessageId }, signal);
            signal.throwIfAborted();
            nearBottom.current = true;
            poll.refresh();
        }} />}
    </div>;
}

export function MessageThread({ id }: { id: string }) {
    const accountId = useViewerId();
    return accountId ? <MessageThreadContent id={id} accountId={accountId} key={id} /> : null;
}
