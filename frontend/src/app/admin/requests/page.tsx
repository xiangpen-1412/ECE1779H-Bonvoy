"use client";

import { useState } from "react";
import { CloudStatus, duration, useAdminRequests, utc, type Requests } from "../admin-data";

function RequestChart({ minutes }: { minutes: Requests["minutes"] }) {
    if (!minutes.length) return <p>No minute samples yet.</p>;
    const peak = Math.max(1, ...minutes.map(({ requests }) => requests));
    const width = 900, height = 120;
    const points = minutes.map(({ requests }, i) => {
        const x = i * width / Math.max(1, minutes.length - 1);
        const y = height - requests * height / peak;
        return `${x},${y}`;
    }).join(" ");
    return (
        <figure className="cloud-chart">
            <div className="cloud-plot">
                <span className="cloud-scale" aria-hidden="true"><span>{peak}</span><span>0</span></span>
                <svg viewBox="0 -2 900 124" preserveAspectRatio="none" role="img" aria-label={`Requests per minute, peak ${Math.max(...minutes.map(m => m.requests))}.`}>
                    <path d="M0 0H900 M0 60H900 M0 120H900" fill="none" stroke="var(--line)" vectorEffect="non-scaling-stroke" />
                    <polyline points={points} fill="none" stroke="var(--forest)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                </svg>
            </div>
            <figcaption><span>{minutes[0].minute.slice(11, 16)} UTC</span><span>{minutes[minutes.length - 1].minute.slice(11, 16)} UTC</span></figcaption>
        </figure>
    );
}

function RequestRow({ request }: { request: Requests["recentRequests"][number] }) {
    const [open, setOpen] = useState(false);
    const detailId = "request-" + request.id;
    return <>
        <tr className="cloud-request-row" onClick={() => setOpen(!open)}>
            <td><time dateTime={request.time}>{request.time.slice(11, 19)}</time></td>
            <th scope="row"><button type="button" className="cloud-disclosure" aria-expanded={open} aria-controls={detailId}>
                <code>{request.method} {request.route}</code>
            </button></th>
            <td>{request.status}</td><td>{duration(request.durationMs)}</td>
        </tr>
        <tr id={detailId} hidden={!open}><td colSpan={4} className="cloud-detail">
            <dl>
                <dt>User</dt><dd>{request.userName || (request.userId ? "Authenticated user" : "No authenticated user recorded")}</dd>
                {request.userId && <><dt>User ID</dt><dd><code>{request.userId}</code></dd></>}
                <dt>Source IP</dt><dd>{request.ip ?? "Unavailable"}</dd>
                <dt>IP registration country</dt><dd>{request.country ?? "Unavailable"}{" · "}
                    <a className="cloud-link" href="https://www.nro.net/" target="_blank" rel="noreferrer">NRO data</a></dd>
                <dt>Completed</dt><dd><time dateTime={request.time}>{utc(request.time)}</time></dd>
            </dl>
        </td></tr>
    </>;
}

export default function CloudRequests() {
    const query = useAdminRequests();
    if (query.error || !query.data) return <CloudStatus error={query.error} retry={query.refetch} />;
    const { asOf, windowMinutes, requests, serverErrors, meanMs, minutes, endpoints, recentRequests } = query.data;
    return (
        <>
            <div className="cloud-title"><div><h1>API requests</h1><p>Current backend instance · Last {windowMinutes} minutes</p></div>
                <time dateTime={asOf}>{utc(asOf)}</time></div>
            <dl className="cloud-totals">
                <div><dt>Requests</dt><dd>{requests.toLocaleString()}</dd></div>
                <div><dt>Server errors</dt><dd>{serverErrors.toLocaleString()}</dd></div>
                <div><dt>Mean duration</dt><dd>{duration(meanMs)}</dd></div>
            </dl>
            <section className="cloud-report"><h2>Requests per minute</h2><RequestChart minutes={minutes} /></section>
            <section className="cloud-report"><h2>Recent requests</h2>
                {recentRequests == null ? <p>Request details unavailable.</p> : recentRequests.length === 0 ?
                    <p>No requests in the last {windowMinutes} minutes.</p> :
                    <div className="cloud-scroll"><table className="cloud-table">
                        <caption>Latest 50 requests · Select a request for details</caption>
                        <thead><tr><th>Time (UTC)</th><th>Method and route</th><th>Status</th><th>Duration</th></tr></thead>
                        <tbody>{recentRequests.map(request => <RequestRow key={request.id} request={request} />)}</tbody>
                    </table></div>}
            </section>
            <section className="cloud-report"><h2>By endpoint</h2>
                {endpoints.length ? <div className="cloud-scroll"><table className="cloud-table">
                    <thead><tr><th>Method and route</th><th>Requests</th><th>5xx</th><th>Mean</th></tr></thead>
                    <tbody>{endpoints.map(endpoint => <tr key={endpoint.method + " " + endpoint.route}>
                        <th scope="row"><code>{endpoint.method} {endpoint.route}</code></th><td>{endpoint.requests.toLocaleString()}</td>
                        <td>{endpoint.serverErrors.toLocaleString()}</td><td>{duration(endpoint.meanMs)}</td>
                    </tr>)}</tbody>
                </table></div> : <p>No API requests recorded in this window.</p>}
            </section>
        </>
    );
}
