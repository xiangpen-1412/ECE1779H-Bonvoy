"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCloudRequest } from "../admin-session";
import { CloudStatus, utc } from "../admin-data";
import { Pager, type Page } from "../admin-controls";

type Entry = { id: string; actorId: string; actorEmail: string | null; targetId: string; targetType: string; action: string; reason: string | null; createdAt: string };
export default function ActivityPage() {
    const request = useCloudRequest();
    const [page, setPage] = useState(1);
    const log = useQuery({ queryKey: ["admin", "audit", page], queryFn: ({ signal }) => request<Page<Entry>>(`audit?page=${page}`, signal) });
    return <><header className="cloud-title"><div><h1>Activity log</h1><p className="admin-subtitle">Account and post moderation decisions, with reasons and administrator attribution.</p></div>
        <button className="button button-secondary" disabled={log.isFetching} onClick={() => void log.refetch()}>Refresh</button></header>
        <section className="cloud-panel admin-panel">{log.error || !log.data ? <CloudStatus error={log.error} retry={log.refetch} /> : <>
            {!log.data.items.length ? <p className="admin-empty">No moderation actions have been recorded yet.</p> : <div className="cloud-scroll"><table className="cloud-table admin-table"><thead><tr><th>Action</th><th>Administrator</th><th>Reason</th><th>Time</th></tr></thead><tbody>
                {log.data.items.map(item => <tr key={item.id}><td>{item.action.toLowerCase().replaceAll("_", " ")}<small>{item.targetType}: {item.targetId}</small></td><td>{item.actorEmail ?? item.actorId}</td><td>{item.reason ?? "—"}</td><td><time>{utc(item.createdAt)}</time></td></tr>)}
            </tbody></table></div>}<Pager data={log.data} select={setPage} />
        </>}</section></>;
}
