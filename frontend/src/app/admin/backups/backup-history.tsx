"use client";
import { utc, type Overview } from "../admin-data";
export function BackupHistory({ history }: { history: Overview["backup"]["history"] }) {
    if (history == null) return <p className="ov-empty">Backup history unavailable.</p>;
    if (!history.length) return <p className="ov-empty">No backup jobs are currently retained by Kubernetes.</p>;
    return <table className="cloud-table ov-backups" aria-labelledby="backup-history-heading">
        <thead><tr><th scope="col">Backup job</th><th scope="col">Status</th><th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Duration</th></tr></thead>
        <tbody>{history.map(job => <tr key={job.name}>
            <th scope="row"><code>{job.name}</code></th>
            <td data-label="Status"><span className="ov-badge" data-tone={job.status === "Succeeded" ? "good" : job.status === "Failed" ? "bad" : undefined}>{job.status}</span></td>
            <td data-label="Started">{job.startedAt ? <time dateTime={job.startedAt}>{utc(job.startedAt)}</time> : "—"}</td>
            <td data-label="Finished">{job.finishedAt ? <time dateTime={job.finishedAt}>{utc(job.finishedAt)}</time> : "—"}</td>
            <td data-label="Duration">{job.durationSeconds === null ? "—" : `${job.durationSeconds.toLocaleString()} s`}</td>
        </tr>)}</tbody>
    </table>;
}
