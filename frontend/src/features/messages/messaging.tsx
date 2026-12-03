"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageCircle, UsersRound } from "lucide-react";
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { circleApi, circleKeys } from "@/features/circles/circle-api";
import type { Page, Person } from "@/features/travel/travel-api";
import { FailureNotice, MoreButton, PersonAvatar, useViewerId } from "@/features/travel/travel-ui";
import { isApiError } from "@/lib/api/api-erros";
import { request } from "@/lib/request/request";
import { conversationApi, inboxKey, type Conversation, type GroupConversation, type Message, type SendMessage } from "./conversation-api";
import { useConversationPoll } from "./conversation-poll";
import { friendsNotInInbox } from "./inbox-friends";
import { composeMessagePath, groupThreadPath, messagesPath, messageThreadPath } from "./message-paths";
import { ThreadPane } from "./thread-pane";

const queryOptions = { staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
const conversationWithKey = (accountId: string, recipientId: string) => [...inboxKey(accountId), "with", recipientId];

function personName(person: Person) {
    return [person.firstName, person.lastName].filter(Boolean).join(" ") || "Traveler";
}

function FriendList({ accountId, recipientId, conversations }: {
    accountId: string;
    recipientId: string | null;
    conversations: readonly Conversation[];
}) {
    const friends = useQuery({
        queryKey: circleKeys.friends(accountId),
        queryFn: ({ signal }) => circleApi.friends(signal),
    });
    const accepted = friends.data?.accepted;
    const available = accepted && friendsNotInInbox(accepted, conversations);

    // When every friend already has a visible thread, avoid an empty duplicate section.
    if (accepted?.length && available?.length === 0) return null;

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
        {available && available.length > 0 && <ul>
            {available.map(person => <li key={person.id}>
                <Link className="conversation-link" href={composeMessagePath(person.id)}
                    aria-current={recipientId === person.id ? "page" : undefined}>
                    <PersonAvatar person={person} />
                    <strong>{personName(person)}</strong>
                </Link>
            </li>)}
        </ul>}
    </section>;
}

function GroupAvatar() {
    return <span className="avatar" aria-hidden="true"><UsersRound size={18} /></span>;
}

function GroupList({ accountId, pathname }: { accountId: string; pathname: string }) {
    const client = useQueryClient();
    const groupKey = circleKeys.groups(accountId);
    const groups = useQuery({
        ...queryOptions,
        staleTime: 0,
        queryKey: groupKey,
        queryFn: ({ signal }) => circleApi.groups(signal),
    });
    const poll = useConversationPoll(Boolean(groups.data), async signal => {
        const freshGroups = await circleApi.groups(signal);
        signal.throwIfAborted();
        if (!client.isFetching({ queryKey: groupKey, exact: true })) client.setQueryData(groupKey, freshGroups);
    });

    return <section className="mail-friends" aria-labelledby="mail-groups-title">
        <div className="mail-inbox-header"><h2 id="mail-groups-title">Groups</h2></div>
        {groups.isPending && <p className="mail-placeholder" role="status">Loading groups…</p>}
        {groups.isError && !groups.data && <FailureNotice retry={() => void groups.refetch()}>Could not load your groups.</FailureNotice>}
        {poll.error !== null && <FailureNotice retry={poll.refresh}>Could not check for group updates.</FailureNotice>}
        {groups.data?.length === 0 && <p className="mail-placeholder">Your travel groups will appear here.</p>}
        {groups.data && groups.data.length > 0 && <ul>
            {groups.data.map(group => {
                const href = groupThreadPath(group.id);
                return <li key={group.id}><Link className="conversation-link" href={href} aria-current={pathname === href ? "page" : undefined}>
                    <GroupAvatar />
                    <strong>{group.name}</strong>
                </Link></li>;
            })}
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

    return <aside className="mail-inbox" aria-label="Inbox, friends, and groups">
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
        <FriendList accountId={accountId} recipientId={recipientId} conversations={conversations} />
        <GroupList accountId={accountId} pathname={pathname} />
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

function FirstMessage({ recipientId, accountId, onStarted }: {
    recipientId: string;
    accountId: string;
    onStarted: (id: string, signal: AbortSignal) => Promise<void>;
}) {
    const recipient = useQuery({
        queryKey: ["account", accountId, "author", recipientId],
        queryFn: ({ signal }) => request<Person>("/api/user/" + encodeURIComponent(recipientId), { signal }),
    });

    if (recipient.isPending) return <div className="mail-placeholder" role="status">Loading traveler…</div>;
    if (recipient.isError) return <div className="mail-placeholder">
        <FailureNotice retry={() => void recipient.refetch()}>Could not load this traveler.</FailureNotice>
        <Link href={messagesPath} className="text-link">Back to inbox</Link>
    </div>;

    const person = recipient.data;
    return <ThreadPane accountId={accountId} title={personName(person)} avatar={<PersonAvatar person={person} />} messages={[]}
        onSend={async (body, clientMessageId, signal) => {
            const sent = await conversationApi.start(person.id, { body, clientMessageId }, signal);
            await onStarted(sent.conversationId, signal);
        }} />;
}

function RecipientConversation({ recipientId, accountId }: { recipientId: string; accountId: string }) {
    const router = useRouter();
    const client = useQueryClient();
    const navigatingTo = useRef<string | null>(null);
    const pairKey = conversationWithKey(accountId, recipientId);
    const isSelf = recipientId === accountId || recipientId === "me";
    const existing = useQuery({
        ...queryOptions,
        queryKey: pairKey,
        queryFn: ({ signal }) => conversationApi.findWith(recipientId, signal),
        enabled: !isSelf,
        staleTime: 0,
    });
    const conversationId = existing.data?.conversationId;

    const openConversation = useCallback((id: string) => {
        if (navigatingTo.current === id) return;
        navigatingTo.current = id;
        router.replace(messageThreadPath(id));
    }, [router]);

    useEffect(() => {
        if (conversationId) openConversation(conversationId);
    }, [conversationId, openConversation]);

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
    return <FirstMessage recipientId={recipientId} accountId={accountId} onStarted={async (id, signal) => {
        await client.cancelQueries({ queryKey: pairKey, exact: true });
        signal.throwIfAborted();
        client.setQueryData(pairKey, { conversationId: id });
        openConversation(id);
        void client.invalidateQueries({ queryKey: [...inboxKey(accountId), "inbox"] });
    }} />;
}

export function InboxHome() {
    const accountId = useViewerId();
    const recipientId = useSearchParams().get("to")?.toLowerCase();

    if (recipientId && accountId) return <RecipientConversation key={recipientId} recipientId={recipientId} accountId={accountId} />;
    return <div className="mail-empty">
        <MessageCircle size={31} aria-hidden="true" />
        <p>Choose a conversation, friend, or group to send a message.</p>
    </div>;
}

type ThreadKind = "direct" | "group";

type ThreadTransport<T extends Message> = {
    history: (id: string, cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;
    after: (id: string, cursor: string, signal: AbortSignal) => Promise<Page<T>>;
    send: (id: string, input: SendMessage, signal: AbortSignal) => Promise<T>;
};

const directTransport = {
    history: conversationApi.messages,
    after: conversationApi.messagesAfter,
    send: conversationApi.send,
};
const groupTransport = {
    history: conversationApi.groupMessages,
    after: conversationApi.groupMessagesAfter,
    send: conversationApi.sendGroup,
};

function conversationUnavailable(error: unknown) {
    return isApiError(error) && (error.status === 403 || error.status === 404);
}

function ThreadUnavailable() {
    return <div className="mail-placeholder">
        <p>This conversation is unavailable.</p>
        <Link href={messagesPath} className="text-link">Back to inbox</Link>
    </div>;
}

function SavedThread<T extends Message>({ id, accountId, kind, title, avatar, transport, senderName }: {
    id: string;
    accountId: string;
    kind: ThreadKind;
    title: string;
    avatar: ReactNode;
    transport: ThreadTransport<T>;
    senderName?: (message: T) => string;
}) {
    const client = useQueryClient();
    const [sendDenied, setSendDenied] = useState(false);
    const historyKey = [...inboxKey(accountId), kind, "messages", id];
    type History = InfiniteData<Page<T>, string | null>;
    const history = useInfiniteQuery({
        ...queryOptions,
        queryKey: historyKey,
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => transport.history(id, pageParam, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
    });

    const poll = useConversationPoll(Boolean(history.data) && !sendDenied, async signal => {
        const fetchingHistory = () => client.isFetching({ queryKey: historyKey, exact: true }) > 0;
        let after = client.getQueryData<History>(historyKey)?.pages[0]?.items[0]?.id ?? null;
        if (!after) {
            const firstPage = await transport.history(id, null, signal);
            signal.throwIfAborted();
            if (firstPage.items.length && !fetchingHistory()) {
                client.setQueryData<History>(historyKey, { pages: [firstPage], pageParams: [null] });
            }
            return;
        }

        while (after) {
            const page = await transport.after(id, after, signal);
            signal.throwIfAborted();
            // A history request holds an older snapshot of the same cache entry.
            // Leave the cursor unchanged when that request is still in flight.
            if (fetchingHistory()) return;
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

    if (sendDenied || [history.error, poll.error].some(conversationUnavailable)) return <ThreadUnavailable />;

    const chronological = history.data?.pages.flatMap(page => page.items).reverse() ?? [];
    const notice = <>
        {history.isPending && <p role="status">Loading messages…</p>}
        {history.isError && !history.data && <FailureNotice retry={() => void history.refetch()}>Could not load messages.</FailureNotice>}
        {history.isFetchNextPageError && <FailureNotice>Could not load older messages.</FailureNotice>}
        {poll.error !== null && <FailureNotice retry={poll.refresh}>Could not check for new messages.</FailureNotice>}
        {kind === "group" && history.data && chronological.length === 0 && <p>No messages yet.</p>}
    </>;

    return <ThreadPane accountId={accountId} title={title} avatar={avatar} messages={chronological} senderName={senderName}
        notice={notice} onLoadOlder={history.hasNextPage ? history.fetchNextPage : undefined} loadingOlder={history.isFetchingNextPage}
        onSend={history.data ? async (body, clientMessageId, signal) => {
            try {
                await transport.send(id, { body, clientMessageId }, signal);
            } catch (error) {
                if (!signal.aborted && conversationUnavailable(error)) setSendDenied(true);
                throw error;
            }
            signal.throwIfAborted();
            poll.refresh();
        } : undefined} />;
}

function ThreadContent({ id, accountId, kind }: { id: string; accountId: string; kind: ThreadKind }) {
    const group = kind === "group";
    const conversation = useQuery<Conversation | GroupConversation>({
        ...queryOptions,
        queryKey: [...inboxKey(accountId), kind, "detail", id],
        queryFn: ({ signal }) => group ? conversationApi.findGroup(id, signal) : conversationApi.find(id, signal),
        staleTime: group ? 0 : Infinity,
        refetchOnMount: group ? "always" : true,
    });

    if (conversationUnavailable(conversation.error)) return <ThreadUnavailable />;
    if (conversation.isError) return <div className="mail-placeholder">
        <FailureNotice retry={() => void conversation.refetch()}>Could not load this conversation.</FailureNotice>
        <Link href={messagesPath} className="text-link">Back to inbox</Link>
    </div>;
    if (conversation.isPending || (group && conversation.isFetching && !conversation.isFetchedAfterMount)) {
        return <p className="mail-placeholder" role="status">Loading conversation…</p>;
    }

    if ("participant" in conversation.data) {
        const person = conversation.data.participant;
        return <SavedThread id={id} accountId={accountId} kind={kind} title={personName(person)} avatar={<PersonAvatar person={person} />}
            transport={directTransport} />;
    }
    return <SavedThread id={id} accountId={accountId} kind={kind} title={conversation.data.name} avatar={<GroupAvatar />}
        transport={groupTransport} senderName={message => personName(message.sender)} />;
}

export function MessageThread({ id }: { id: string }) {
    const accountId = useViewerId();
    return accountId ? <ThreadContent id={id} accountId={accountId} kind="direct" key={id} /> : null;
}

export function GroupMessageThread({ id }: { id: string }) {
    const accountId = useViewerId();
    return accountId ? <ThreadContent id={id} accountId={accountId} kind="group" key={id} /> : null;
}
