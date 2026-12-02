import { request, type ApiRequestOptions } from "@/lib/request/request";
import { requestConfig } from "@/lib/request/request-config";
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

export type GroupMessage = Message & { sender: Person };

export type GroupConversation = { id: string; name: string };

export type SendMessage = { body: string; clientMessageId: string };
const base = "/api/conversations";
const threadPath = (id: string) => base + "/" + encodeURIComponent(id);
const messagePath = (id: string) => threadPath(id) + "/messages";
const groupPath = (id: string) => base + "/groups/" + encodeURIComponent(id);
const groupMessagePath = (id: string) => groupPath(id) + "/messages";
const pagePath = (path: string, cursor: string | null) => cursor ? path + "?cursor=" + encodeURIComponent(cursor) : path;

export function hasSecureMessagingTransport(): boolean {
    if (typeof window === "undefined" || window.location.protocol !== "https:"
        || !window.isSecureContext || !requestConfig.baseUrl) return false;

    try {
        const url = new URL(requestConfig.baseUrl, window.location.origin);
        return url.protocol === "https:" && !url.username && !url.password;
    } catch {
        return false;
    }
}

async function conversationRequest<T>(path: string, options: ApiRequestOptions) {
    if (!hasSecureMessagingTransport()) {
        throw new Error("Private messaging requires a secure connection.");
    }

    return request<T>(path, { ...options, cache: "no-store", redirect: "error" });
}

export const conversationApi = {
    availability: (signal: AbortSignal) =>
        conversationRequest<{ enabled: boolean }>(base + "/availability", { signal }),
    list: (cursor: string | null, signal: AbortSignal) =>
        conversationRequest<Page<Conversation>>(pagePath(base, cursor), { signal }),
    findWith: (recipientId: string, signal: AbortSignal) =>
        conversationRequest<{ conversationId: string | null }>(base + "/with/" + encodeURIComponent(recipientId), { signal }),
    find: (id: string, signal: AbortSignal) => conversationRequest<Conversation>(threadPath(id), { signal }),
    messages: (id: string, cursor: string | null, signal: AbortSignal) =>
        conversationRequest<Page<Message>>(pagePath(messagePath(id), cursor), { signal }),
    messagesAfter: (id: string, after: string, signal: AbortSignal) =>
        conversationRequest<Page<Message>>(messagePath(id) + "?" + new URLSearchParams({ after }), { signal }),
    findGroup: (id: string, signal: AbortSignal) => conversationRequest<GroupConversation>(groupPath(id), { signal }),
    groupMessages: (id: string, cursor: string | null, signal: AbortSignal) =>
        conversationRequest<Page<GroupMessage>>(pagePath(groupMessagePath(id), cursor), { signal }),
    groupMessagesAfter: (id: string, after: string, signal: AbortSignal) =>
        conversationRequest<Page<GroupMessage>>(groupMessagePath(id) + "?" + new URLSearchParams({ after }), { signal }),
    sendGroup: (id: string, input: SendMessage, signal: AbortSignal) =>
        conversationRequest<GroupMessage>(groupMessagePath(id), { method: "POST", body: input, signal }),
    start: (recipientId: string, input: SendMessage, signal: AbortSignal) =>
        conversationRequest<{ conversationId: string; message: Message }>(base, { method: "POST", body: { recipientId, ...input }, signal }),
    send: (id: string, input: SendMessage, signal: AbortSignal) =>
        conversationRequest<Message>(messagePath(id), { method: "POST", body: input, signal }),
};

export const inboxKey = (accountId: string) => ["account", accountId, "conversations"];
