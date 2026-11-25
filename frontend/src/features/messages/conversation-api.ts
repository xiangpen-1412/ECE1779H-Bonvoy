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
const pagePath = (path: string, cursor: string | null) => cursor ? path + "?cursor=" + encodeURIComponent(cursor) : path;

export const conversationApi = {
    list: (cursor: string | null, signal: AbortSignal) =>
        request<Page<Conversation>>(pagePath(base, cursor), { signal }),
    find: (id: string, signal: AbortSignal) => request<Conversation>(threadPath(id), { signal }),
    messages: (id: string, cursor: string | null, signal: AbortSignal) =>
        request<Page<Message>>(pagePath(threadPath(id) + "/messages", cursor), { signal }),
    start: (recipientId: string, input: SendMessage) =>
        request<{ conversationId: string; message: Message }>(base, { method: "POST", body: { recipientId, ...input } }),
    send: (id: string, input: SendMessage) =>
        request<Message>(threadPath(id) + "/messages", { method: "POST", body: input }),
};

export const inboxKey = (accountId: string) => ["account", accountId, "conversations"];
