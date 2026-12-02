import { request } from "@/lib/request/request";
import type { Page, Person } from "@/features/travel/travel-api";

export type Message = {
    id: string;
    senderId: string;
    body: string;
    createdAt: string;
};

export type Conversation = {
    id: string;
    participant: Person;
    lastMessage: Message | null;
    lastMessageAt: string;
};

type SendMessage = { body: string; clientMessageId: string };
const base = "/api/conversations";
const threadPath = (id: string) => base + "/" + encodeURIComponent(id);
const messagePath = (id: string) => threadPath(id) + "/messages";
const pagePath = (path: string, cursor: string | null) => cursor ? path + "?cursor=" + encodeURIComponent(cursor) : path;

export const conversationApi = {
    list: (cursor: string | null, signal: AbortSignal) =>
        request<Page<Conversation>>(pagePath(base, cursor), { signal }),
    find: (id: string, signal: AbortSignal) => request<Conversation>(threadPath(id), { signal }),
    messages: (id: string, cursor: string | null, signal: AbortSignal) =>
        request<Page<Message>>(pagePath(messagePath(id), cursor), { signal }),
    messagesAfter: (id: string, after: string, signal: AbortSignal) =>
        request<Page<Message>>(messagePath(id) + "?" + new URLSearchParams({ after }), { signal }),
    start: (recipientId: string, input: SendMessage, signal: AbortSignal) =>
        request<{ conversationId: string; message: Message }>(base, { method: "POST", body: { recipientId, ...input }, signal }),
    send: (id: string, input: SendMessage, signal: AbortSignal) =>
        request<Message>(messagePath(id), { method: "POST", body: input, signal }),
};

export const inboxKey = (accountId: string) => ["account", accountId, "conversations"];
