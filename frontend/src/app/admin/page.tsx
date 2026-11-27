"use client";

import Link from "next/link";
import { CloudStatus, duration, useAdminOverview, useAdminRequests, utc } from "./admin-data";

function version(tag: string | null) {
    if (!tag) return "Unavailable";
    return <code title={tag}>{/^[a-f0-9]{40}$/i.test(tag) ? tag.slice(0, 7) : tag}</code>;
}

export default function CloudOverview() {
    const overview = useAdminOverview();
    const traffic = useAdminRequests();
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
                        <tbody>{services.map(({ name, ready, desired }) => {
                            const known = ready !== null && desired !== null;
                            const available = known && ready >= desired && desired > 0;
                            return <tr key={name}><th scope="row">{name}</th>
                                <td><span className={available ? "cloud-ok" : undefined}>{known ? (available ? "Ready" : "Not ready") : "Unknown"}</span></td>
                                <td>{known ? `${ready}/${desired}` : "—"}</td></tr>;
                        })}</tbody>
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
                    </section>
                </div>
            </div>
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
