"use client";

import { useState } from "react";
import { Download, Share2 } from "lucide-react";
import { travelApi, describeFailure, type Post } from "./travel-api";

export function PostSharing({ post }: { post: Post }) {
    const [status, setStatus] = useState("");
    const [busy, setBusy] = useState(false);
    const [manualLink, setManualLink] = useState("");
    const [download, setDownload] = useState<{ url: string; expiresAt: string } | null>(null);
    async function share() {
        const url = new URL("/posts/" + post.id, window.location.origin).href;
        setStatus("");
        if (navigator.share) {
            try { await navigator.share({ title: post.title, url }); return; }
            catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
        }
        try { await navigator.clipboard.writeText(url); setStatus("Post link copied."); }
        catch { setManualLink(url); setStatus("Copy the link below to share this story."); }
    }
    async function prepareDownload() {
        setBusy(true);
        setStatus("");
        setDownload(null);
        try { setDownload(await travelApi.downloadImageUrl(post.id)); }
        catch (error) { setStatus(describeFailure(error, "Could not prepare the download. Try again.")); }
        finally { setBusy(false); }
    }
    return <div className="detail-section">
        <div className="inline-actions">
            <button className="button button-secondary" type="button" onClick={() => void share()}><Share2 size={16} /> Share post</button>
            {post.image && <button className="button button-secondary" type="button" disabled={busy} onClick={() => void prepareDownload()}><Download size={16} />{busy ? "Preparing photo…" : "Download photo"}</button>}
            {download && <a className="text-link" href={download.url} download rel="noreferrer" onClick={event => {
                if (Date.parse(download.expiresAt) <= Date.now()) {
                    event.preventDefault();
                    setDownload(null);
                    setStatus("This download link expired. Prepare a new download.");
                }
            }}>Save photo to your device</a>}
        </div>
        {status && <p role="status">{status}</p>}
        {manualLink && <label className="field">Post link<input readOnly value={manualLink} onFocus={event => event.target.select()} /></label>}
    </div>;
}
