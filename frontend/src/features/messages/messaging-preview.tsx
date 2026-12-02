"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, MessageCircle, Send } from "lucide-react";
import { PersonAvatar } from "@/features/travel/travel-ui";

type PreviewMessage = { id: string; body: string; mine: boolean; time: string };
const travelers = [
    { id: "maya", firstName: "Maya", lastName: "Chen", topic: "Kyoto in the spring", message: "The riverside walk was my favorite part of Kyoto. Have you been?" },
    { id: "alex", firstName: "Alex", lastName: "Rivera", topic: "A weekend in Banff", message: "I’m putting together a list of short hikes around the lake." },
];
const initialHistory: Record<string, PreviewMessage[]> = Object.fromEntries(travelers.map(person => [
    person.id, [{ id: person.id + "-intro", body: person.message, mine: false, time: "2026-11-23T15:30:00Z" }],
]));

export function MessagingPreview() {
    const [selected, setSelected] = useState<string | null>(null);
    const [history, setHistory] = useState(initialHistory);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const bottom = useRef<HTMLDivElement>(null);
    const nextMessageId = useRef(0);
    const person = travelers.find(traveler => traveler.id === selected);
    const draft = selected ? drafts[selected] ?? "" : "";

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!selected || !draft.trim()) return;
        const message = { id: "preview-" + nextMessageId.current, body: draft.trim(), mine: true, time: new Date().toISOString() };
        nextMessageId.current += 1;
        setHistory(current => ({ ...current, [selected]: [...current[selected], message] }));
        setDrafts(current => ({ ...current, [selected]: "" }));
        requestAnimationFrame(() => bottom.current?.scrollIntoView({ block: "nearest" }));
    }

    return <div className="shell page-section">
        <header className="page-heading">
            <h1 className="editorial-title">Messages</h1>
            <p className="lede">Keep the conversation going.</p>
        </header>
        <div className="preview-notice" role="note">
            <strong>Messaging preview · sample conversations</strong>
            <p>Try the interface with fictional travelers. Messages stay in this page until you reload and are never delivered. Live messaging is awaiting the backend integration.</p>
        </div>
        <div className={"mailbox" + (person ? " has-thread" : "")}>
            <aside className="mail-inbox" aria-label="Sample conversations">
                <div className="mail-inbox-header"><h2>Inbox</h2><span>Preview</span></div>
                <ul>{travelers.map(traveler => <li key={traveler.id}>
                    <button className="conversation-link preview-contact" type="button" aria-pressed={selected === traveler.id} onClick={() => setSelected(traveler.id)}>
                        <PersonAvatar person={traveler} />
                        <div><strong>{traveler.firstName} {traveler.lastName}</strong><p>{history[traveler.id].at(-1)?.body}</p></div>
                    </button>
                </li>)}</ul>
            </aside>
            <section className="mail-content" aria-label="Selected sample conversation">
                {person ? <div className="mail-thread">
                    <header className="mail-thread-header">
                        <button type="button" className="button button-secondary" aria-label="Back to conversations" onClick={() => setSelected(null)}><ArrowLeft size={18} /></button>
                        <PersonAvatar person={person} />
                        <div><h2>{person.firstName} {person.lastName}</h2><p>{person.topic}</p></div>
                    </header>
                    <div className="message-history" role="log" aria-live="polite" aria-label="Sample message history">
                        <ol className="message-list">{history[person.id].map(message => <li className={"message-row" + (message.mine ? " sent" : "")} key={message.id}>
                            <div className="message-bubble"><p>{message.body}</p><time dateTime={message.time}>{new Date(message.time).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC{message.mine ? " · Preview only" : ""}</time></div>
                        </li>)}</ol><div ref={bottom} />
                    </div>
                    <form className="message-form" onSubmit={send}>
                        <label className="field">Preview message<textarea maxLength={2000} required value={draft} onChange={event => setDrafts(current => ({ ...current, [person.id]: event.target.value }))} placeholder="Write a message…" /></label>
                        <button className="button button-primary" type="submit" disabled={!draft.trim()}><Send size={16} /> Send preview</button>
                    </form>
                </div> : <div className="mail-empty"><MessageCircle size={36} /><h2>Your travel conversations</h2><p>Choose a sample traveler to try the chat.</p></div>}
            </section>
        </div>
    </div>;
}
