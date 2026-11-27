"use client";

import Link from "next/link";
import { useState } from "react";
import { CloudStatus, duration, useAdminOverview, useAdminRequests, utc, type Overview } from "./admin-data";

function version(tag: string | null) {
    if (!tag) return "Unavailable";
    return <code title={tag}>{/^[a-f0-9]{40}$/i.test(tag) ? tag.slice(0, 7) : tag}</code>;
}

function podAge(start: string, checkedAt: string) {
    const minutes = Math.max(0, Math.floor((Date.parse(checkedAt) - Date.parse(start)) / 60000));
    if (minutes < 1) return "less than a minute";
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    return `${Math.floor(minutes / 1440)} d ${Math.floor(minutes % 1440 / 60)} h`;
}

function ServiceRow({ service, checkedAt }: { service: Overview["services"][number]; checkedAt: string }) {
    const [open, setOpen] = useState(false);
    const { name, ready, desired, pods } = service;
    const known = ready !== null && desired !== null;
    const available = known && ready >= desired && desired > 0;
    const id = "pods-" + name;
    return <>
        <tr>
            <th scope="row"><button type="button" className="cloud-disclosure" aria-expanded={open}
                aria-controls={id} onClick={() => setOpen(!open)}>{name}</button></th>
            <td><span className={available ? "cloud-ok" : undefined}>{known ? (available ? "Ready" : "Not ready") : "Unknown"}</span></td>
            <td>{known ? `${ready}/${desired}` : "—"}</td>
        </tr>
        <tr id={id} hidden={!open}><td colSpan={3} className="cloud-detail">
            {pods == null ? <p>Pod details unavailable.</p> : pods.length === 0 ? <p>No pods found for {name}.</p> :
                pods.map(pod => <div key={pod.name}>
                    <code>{pod.name}</code>
                    <dl>
                        <dt>Worker node</dt><dd>{pod.node ?? "Unassigned"}</dd>
                        <dt>Started</dt><dd>{pod.startedAt ? <time dateTime={pod.startedAt}>{utc(pod.startedAt)}</time> : "—"}</dd>
                        <dt>Pod age</dt><dd>{pod.startedAt ? podAge(pod.startedAt, checkedAt) : "—"}</dd>
                        <dt>Container restarts</dt><dd>{pod.restarts ?? "—"}</dd>
                    </dl>
                </div>)}
        </td></tr>
    </>;
}

function BackupHistory({ history }: { history: Overview["backup"]["history"] }) {
    if (history == null) return <p>Backup history unavailable.</p>;
    if (!history.length) return <p>No backup jobs are currently retained by Kubernetes.</p>;
    return <div className="cloud-scroll"><table className="cloud-table">
        <thead><tr><th>Backup job</th><th>Status</th><th>Started</th><th>Finished</th><th>Duration</th></tr></thead>
        <tbody>{history.map(job => <tr key={job.name}>
            <th scope="row"><code>{job.name}</code></th><td>{job.status}</td>
            <td>{job.startedAt ? <time dateTime={job.startedAt}>{utc(job.startedAt)}</time> : "—"}</td>
            <td>{job.finishedAt ? <time dateTime={job.finishedAt}>{utc(job.finishedAt)}</time> : "—"}</td>
            <td>{job.durationSeconds === null ? "—" : `${job.durationSeconds.toLocaleString()} s`}</td>
        </tr>)}</tbody>
    </table></div>;
}

export default function CloudOverview() {
    const overview = useAdminOverview();
    const traffic = useAdminRequests();
    const [showHistory, setShowHistory] = useState(false);
    if (overview.error || !overview.data) return <CloudStatus error={overview.error} retry={overview.refetch} />;
    const { checkedAt, services, databaseOk, releases, backup, insightsUrl, actionsUrl } = overview.data;
    return (
        <>
            <div className="cloud-title"><h1>Cloud overview</h1><time dateTime={checkedAt}>{utc(checkedAt)}</time></div>
            <div className="cloud-columns">
                <section>
                    <h2>Service health</h2>
                    <table className="cloud-table">
                        <thead><tr><th>Service</th><th>Status</th><th>Instances</th></tr></thead>
                        <tbody>{services.map(service => <ServiceRow key={service.name} service={service} checkedAt={checkedAt} />)}</tbody>
                    </table>
                    <p className="cloud-connection">Database connection <strong>{databaseOk ? "OK" : "Unavailable"}</strong></p>
                </section>
                <div className="cloud-aside">
                    <section><h2>Resource monitoring</h2>
                        <p>Toronto · TOR1</p><a className="cloud-link" href={insightsUrl} target="_blank" rel="noreferrer">Open DigitalOcean Insights ↗</a>
                    </section>
                    <section><h2>Current release</h2>
                        <dl><dt>Frontend</dt><dd>{version(releases.frontend)}</dd>
                            <dt>Backend</dt><dd>{version(releases.backend)}</dd></dl>
                        <a className="cloud-link" href={actionsUrl} target="_blank" rel="noreferrer">View GitHub Actions ↗</a>
                    </section>
                    <section><h2>Data protection</h2>
                        <dl><dt>Volume</dt><dd>{[backup.volumePhase, backup.volumeCapacity].filter(Boolean).join(" · ") || "Unavailable"}</dd>
                            <dt>Backup schedule</dt><dd>{backup.suspended ? "Paused" : [backup.schedule, backup.timeZone].filter(Boolean).join(" · ") || "Unavailable"}</dd>
                            <dt>Last successful backup</dt><dd>{backup.lastSuccess ? utc(backup.lastSuccess) : "No result available"}</dd>
                            <dt>Restore drill</dt><dd>Manual · result untracked</dd></dl>
                        <button type="button" className="cloud-disclosure cloud-history-toggle" aria-expanded={showHistory}
                            aria-controls="backup-history" onClick={() => setShowHistory(!showHistory)}>Backup history</button>
                    </section>
                </div>
            </div>
            <section id="backup-history" hidden={!showHistory} className="cloud-report">
                <h2>Backup history</h2><BackupHistory history={backup.history} />
            </section>
            <section className="cloud-strip">
                <h2>API requests</h2>
                {traffic.data && !traffic.error ? <p>
                    <strong>{traffic.data.requests.toLocaleString()}</strong> requests · <strong>{traffic.data.serverErrors.toLocaleString()}</strong> server errors · <strong>{duration(traffic.data.meanMs)}</strong> mean
                </p> : <p role="status">{traffic.error ? "Request metrics unavailable" : "Loading request metrics…"}</p>}
                <Link className="cloud-link" href="/admin/requests">View requests →</Link>
            </section>
        </>
    );
}
