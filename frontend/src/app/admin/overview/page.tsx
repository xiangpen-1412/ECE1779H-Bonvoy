"use client";

import Link from "next/link";
import { Activity, ArrowUpRight, Clock3, Database, GitBranch, Layers3, Server } from "lucide-react";
import { useState } from "react";
import { CloudStatus, useAdminOverview, utc, type Overview } from "../admin-data";
import "../overview.css";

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
    const available = known && desired > 0 && ready >= desired;
    const id = "pods-" + name;
    return <>
        <tr className="ov-service-row" data-open={open}>
            <th scope="row"><button type="button" className="cloud-disclosure ov-service-toggle"
                aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{name}</button></th>
            <td><span className="ov-badge" data-tone={known ? (available ? "good" : "bad") : undefined}>
                {known ? (available ? "Ready" : "Not ready") : "Unknown"}
            </span></td>
            <td className="ov-count">{known ? `${ready} / ${desired}` : "—"}</td>
        </tr>
        <tr id={id} hidden={!open}><td colSpan={3} className="ov-detail-cell">
            {pods == null ? <p>Pod details unavailable.</p> : pods.length === 0 ? <p>No pods found for {name}.</p> :
                <ul className="ov-pods">{pods.map(pod => <li key={pod.name}>
                    <div className="ov-pod-name"><Layers3 size={15} aria-hidden="true"/><code>{pod.name}</code></div>
                    <dl className="ov-pod-facts">
                        <div><dt>Worker node</dt><dd>{pod.node ?? "Unassigned"}</dd></div>
                        <div><dt>Started</dt><dd>{pod.startedAt ? <time dateTime={pod.startedAt}>{utc(pod.startedAt)}</time> : "—"}</dd></div>
                        <div><dt>Pod age</dt><dd>{pod.startedAt ? podAge(pod.startedAt, checkedAt) : "—"}</dd></div>
                        <div><dt>Container restarts</dt><dd>{pod.restarts ?? "—"}</dd></div>
                    </dl>
                </li>)}</ul>}
        </td></tr>
    </>;
}

function WorkerPlacement({ services }: { services: Overview["services"] }) {
    const nodes = new Map<string, { name: string; service: string }[]>();
    for (const service of services) {
        for (const pod of service.pods ?? []) {
            const node = pod.node ?? "Awaiting assignment";
            const entry = { name: pod.name, service: service.name };
            const pods = nodes.get(node);
            if (pods) pods.push(entry);
            else nodes.set(node, [entry]);
        }
    }
    return <section className="cloud-panel ov-placement" aria-labelledby="worker-heading">
        <header className="ov-heading"><Server size={20} aria-hidden="true"/><h2 id="worker-heading">Worker and pod placement</h2></header>
        {nodes.size > 0 ? <div className="ov-workers">
            {Array.from(nodes).sort(([a], [b]) => a.localeCompare(b)).map(([node, pods]) =>
                <div key={node} className="ov-worker">
                    <h3>{node}<span>{pods.length} {pods.length === 1 ? "pod" : "pods"}</span></h3>
                    <ul>{pods.map(pod => <li key={pod.name}>
                        <span>{pod.service}</span><code>{pod.name}</code>
                    </li>)}</ul>
                </div>)}
        </div> : <p className="ov-empty">{services.some(service => service.pods === null)
            ? "Pod placement is unavailable." : "No application pods found."}</p>}
    </section>;
}

export default function CloudOverview() {
    const overview = useAdminOverview();
    if (overview.error || !overview.data) return <CloudStatus error={overview.error} retry={overview.refetch} />;
    const { checkedAt, services, databaseOk, releases, backup, insightsUrl } = overview.data;

    return <div className="cloud-overview">
        <div className="cloud-title"><h1>Cloud overview</h1>
            <div className="ov-updated"><Clock3 size={15} aria-hidden="true"/> Updated <time dateTime={checkedAt}>{utc(checkedAt)}</time></div>
        </div>
        <div className="ov-layout">
            <section className="cloud-panel ov-health" aria-labelledby="services-heading">
                <header className="ov-heading"><h2 id="services-heading">Service health</h2></header>
                <table className="cloud-table ov-services" aria-labelledby="services-heading">
                    <thead><tr><th scope="col">Service</th><th scope="col">Status</th><th scope="col" className="ov-count">Replicas <span>(ready/<wbr/>desired)</span></th></tr></thead>
                    <tbody>{services.map(service => <ServiceRow key={service.name} service={service} checkedAt={checkedAt} />)}</tbody>
                </table>
                <div className="ov-database"><span><Database size={16} aria-hidden="true"/>Database connection</span>
                    <strong className="ov-badge" data-tone={databaseOk ? "good" : "bad"}>{databaseOk ? "Connected" : "Unavailable"}</strong></div>
                <div className="ov-database"><span>Database volume</span><span>{[backup.volumePhase, backup.volumeCapacity].filter(Boolean).join(" · ") || "Unavailable"}</span></div>
            </section>
            <div className="cloud-panel ov-resources">
                <section aria-labelledby="release-heading"><div className="ov-secondary-heading">
                    <GitBranch size={18} aria-hidden="true"/><h2 id="release-heading">Workflow history</h2></div>
                    <p>Inspect workflow runs and job steps in the admin console.</p>
                    <Link className="cloud-link ov-resource-link" href="/admin/actions">Browse GitHub Actions →</Link>
                    <details><summary className="admin-subtitle">Deployed versions</summary><dl className="ov-releases"><div><dt>Frontend</dt><dd>{version(releases.frontend)}</dd></div>
                        <div><dt>Backend</dt><dd>{version(releases.backend)}</dd></div></dl></details>
                </section>
                <section aria-labelledby="monitor-heading"><div className="ov-secondary-heading">
                    <Activity size={18} aria-hidden="true"/><h2 id="monitor-heading">Resource monitoring</h2></div>
                    <p>Toronto · TOR1</p>
                    <a className="cloud-link ov-resource-link" href={insightsUrl} target="_blank" rel="noreferrer">Open DigitalOcean Insights <ArrowUpRight size={15} aria-hidden="true"/></a>
                </section>
            </div>
        </div>
        <WorkerPlacement services={services} />
    </div>;
}
