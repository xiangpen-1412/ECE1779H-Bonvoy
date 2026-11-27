"use client";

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

export default function CloudRequests() {
    const query = useAdminRequests();
    if (query.error || !query.data) return <CloudStatus error={query.error} retry={query.refetch} />;
    const { asOf, windowMinutes, requests, serverErrors, meanMs, minutes, endpoints, recentFailures } = query.data;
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
            <section className="cloud-report"><h2>Recent failed requests</h2>
                {recentFailures == null ? <p>Failure details unavailable.</p> : recentFailures.length === 0 ?
                    <p>No failed requests in the last {windowMinutes} minutes.</p> :
                    <div className="cloud-scroll"><table className="cloud-table">
                        <caption>Latest 4xx and 5xx responses · Up to 50</caption>
                        <thead><tr><th>Time (UTC)</th><th>Method and route</th><th>Status</th><th>Duration</th></tr></thead>
                        <tbody>{recentFailures.map((failure, index) => <tr key={failure.time + "-" + index}>
                            <td><time dateTime={failure.time}>{failure.time.slice(11, 19)}</time></td>
                            <th scope="row"><code>{failure.method} {failure.route}</code></th>
                            <td>{failure.status}</td><td>{duration(failure.durationMs)}</td>
                        </tr>)}</tbody>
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
