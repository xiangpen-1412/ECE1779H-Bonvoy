import Link from "next/link";

export default function ConversationPage() {
    return <div className="shell page-section">
        <h1 className="editorial-title">Conversation unavailable</h1>
        <p className="lede">Live conversations are awaiting the messaging backend.</p>
        <Link className="button button-secondary" href="/messages">Try the messaging preview</Link>
    </div>;
}
