"use client";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { FormError } from "@/component/auth/form-error";
import { useCloudRequest } from "../admin-session";
import { CloudStatus, useAdminOverview, utc } from "../admin-data";
import { BackupHistory } from "./backup-history";
import "../overview.css";

type BackupFile = { name: string; size: number; modifiedAt: string | null; etag: string | null };
export default function BackupsPage() {
    const request = useCloudRequest();
    const overview = useAdminOverview();
    const [downloadName, setDownloadName] = useState<string | null>(null);
    const files = useQuery({ queryKey: ["admin", "backups"], queryFn: ({ signal }) => request<{ location: string; items: BackupFile[]; checkedAt: string }>("backups", signal), refetchInterval: 60000 });
    const download = useMutation({ mutationFn: (file: BackupFile) => request<{ url: string }>(`backups/${encodeURIComponent(file.name)}/download`, undefined, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etag: file.etag }) }),
        onSuccess: ({ url }) => { window.location.assign(url); } });
    const backup = overview.data?.backup;
    return <div className="admin-stack cloud-overview"><header className="cloud-title"><div><h1>Database backups</h1><p className="admin-subtitle">Download stored snapshots and check scheduled backup jobs.</p></div>
        <button className="button button-secondary" disabled={files.isFetching || overview.isFetching} onClick={() => { void files.refetch(); void overview.refetch(); }}>Refresh</button></header>
        <div className="admin-notice">Backups use seven private weekday slots. Each weekday’s file is replaced after its next successful upload. Job history and stored files have separate retention.</div>
        <section className="cloud-panel admin-panel"><h2>Backup files</h2>
            {files.error || !files.data ? <CloudStatus error={files.error} retry={files.refetch} /> : <>
                <p className="admin-subtitle" style={{ marginBottom: 16 }}>Storage: <code>{files.data.location}</code></p>
                {!files.data.items.length ? <p className="admin-empty">No retained backup files were found.</p> : <div className="cloud-scroll"><table className="cloud-table admin-table"><thead><tr><th>File</th><th>Size</th><th>Last uploaded</th><th>Action</th></tr></thead><tbody>
                    {files.data.items.map(file => <tr key={file.name}><td><code>{file.name}</code><small>PostgreSQL custom-format dump</small></td><td>{(file.size / 1024 / 1024).toLocaleString(undefined, { maximumFractionDigits: 2 })} MB</td>
                        <td>{file.modifiedAt ? utc(file.modifiedAt) : "—"}</td><td><button className="button button-secondary" disabled={download.isPending || !file.etag || !file.size} onClick={() => { setDownloadName(file.name); download.mutate(file); }}>{download.isPending && downloadName === file.name ? "Preparing…" : "Download"}</button></td></tr>)}
                </tbody></table></div>}
            </>}
            <FormError error={download.error} fallback="Could not download this backup. Refresh the file list and try again." />
            {download.isSuccess && <p role="status" className="admin-subtitle">Download requested. The private link expires after one minute.</p>}
        </section>
        <section className="cloud-panel admin-panel"><h2>Schedule and job history</h2>
            {overview.error || !backup ? <CloudStatus error={overview.error} retry={overview.refetch} /> : <>
                <p className="admin-subtitle" style={{ marginBottom: 18 }}>Schedule: {backup.suspended ? "Paused" : [backup.schedule, backup.timeZone].filter(Boolean).join(" · ") || "Unavailable"} · Last success: {backup.lastSuccess ? utc(backup.lastSuccess) : "No result available"}</p>
                <h3 id="backup-history-heading" className="sr-only">Backup job history</h3><div className="cloud-scroll"><BackupHistory history={backup.history} /></div>
            </>}
        </section>
    </div>;
}
