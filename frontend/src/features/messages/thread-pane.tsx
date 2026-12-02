"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { describeFailure } from "@/features/travel/travel-api";
import { LocalDate, MoreButton } from "@/features/travel/travel-ui";
import type { Message } from "./conversation-api";
import { messagesPath } from "./message-paths";

type SendMessageHandler = (body: string, id: string, signal: AbortSignal) => Promise<void>;

function clientMessageId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

type SendInput = { body: string; id: string; controller: AbortController };

function MessageInput({ onSend }: { onSend: SendMessageHandler }) {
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

type ThreadPaneProps<T extends Message> = {
    title: string;
    avatar: ReactNode;
    accountId: string;
    messages: T[];
    senderName?: (message: T) => string;
    notice?: ReactNode;
    onLoadOlder?: () => Promise<unknown>;
    loadingOlder?: boolean;
    onSend?: SendMessageHandler;
};

export function ThreadPane<T extends Message>({
    title, avatar, accountId, messages, senderName, notice, onLoadOlder, loadingOlder = false, onSend,
}: ThreadPaneProps<T>) {
    const scroller = useRef<HTMLDivElement>(null);
    const nearBottom = useRef(true);
    const lastId = messages.at(-1)?.id;

    useEffect(() => {
        if (scroller.current && nearBottom.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    }, [lastId]);

    async function loadOlder() {
        const before = scroller.current?.scrollHeight ?? 0;
        const top = scroller.current?.scrollTop ?? 0;
        await onLoadOlder?.();
        requestAnimationFrame(() => {
            if (scroller.current) scroller.current.scrollTop = top + scroller.current.scrollHeight - before;
        });
    }

    return <div className="mail-thread">
        <header className="mail-thread-header">
            {avatar}
            <div><h2>{title}</h2><Link className="text-link thread-back" href={messagesPath}>Back to inbox</Link></div>
        </header>
        <div className="message-history" ref={scroller} onScroll={event => {
            const node = event.currentTarget;
            nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
        }}>
            {notice}
            {onLoadOlder && <MoreButton busy={loadingOlder} action={() => void loadOlder()} label="Load older messages" />}
            <ol className="message-list" aria-label="Message history" aria-live="polite">
                {messages.map(message => {
                    const mine = message.senderId === accountId;
                    return <li className={"message-row" + (mine ? " sent" : "")} key={message.id}>
                        <div className="message-bubble">
                            {senderName ? <strong>{senderName(message)}</strong> : <span className="sr-only">{mine ? "You" : title}: </span>}
                            <p>{message.body}</p>
                            <LocalDate value={message.createdAt} />
                        </div>
                    </li>;
                })}
            </ol>
        </div>
        {onSend && <MessageInput onSend={async (body, clientMessageId, signal) => {
            await onSend(body, clientMessageId, signal);
            nearBottom.current = true;
        }} />}
    </div>;
}
