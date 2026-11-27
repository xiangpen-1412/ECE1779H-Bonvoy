"use client";

import { Fragment, useState, type FormEvent } from "react";
import { CloudStatus, duration, useAdminRequests, useRequestDetails, utc, type Requests } from "../admin-data";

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

function RequestFilters({ apply }: { apply: (filters: string) => void }) {
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget)) {
            if (typeof value === "string" && value) params.set(name, name === "status" ? String(Number(value)) : value);
        }
        apply(params.toString());
    }

    return <form className="cloud-filters" onSubmit={submit}>
        <label className="field">Time range<select name="windowMinutes" defaultValue="15">
            {[5, 10, 15].map(value => <option key={value} value={value}>Last {value} minutes</option>)}
        </select></label>
        <label className="field">Method<select name="method">
            <option value="">All methods</option>
            {["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map(method => <option key={method}>{method}</option>)}
        </select></label>
        <label className="field">Outcome<select name="outcome">
            <option value="">All outcomes</option><option value="success">Success</option><option value="failure">Failure</option>
        </select></label>
        <label className="field">Status code<input name="status" type="number" min={100} max={599} step={1} placeholder="Any code" /></label>
        <button className="button button-secondary" type="submit">Apply filters</button>
    </form>;
}

function Pagination({ page, pageSize, total, label, select }: {
    page: number; pageSize: number; total: number; label: string; select: (next: number) => void;
}) {
    const pages = Math.ceil(total / pageSize);
    if (pages <= 1) return null;
    return <nav className="cloud-pager" aria-label={label}>
        <button className="button button-secondary" disabled={page <= 1} onClick={() => select(page - 1)}>Previous</button>
        <span>Page {page} of {pages}</span>
        <button className="button button-secondary" disabled={page >= pages} onClick={() => select(page + 1)}>Next</button>
    </nav>;
}

function RequestList({ params, selectPage }: { params: URLSearchParams; selectPage: (next: number) => void }) {
    const query = useRequestDetails(params);
    if (query.error || !query.data) return <CloudStatus error={query.error} retry={query.refetch} />;
    const { items, page, pageSize, total } = query.data;
    if (!items.length) return <p>No matching requests.</p>;

    return <>
        <div className="cloud-scroll"><table className="cloud-table cloud-log">
            <caption>Requests · Newest first</caption>
            <thead><tr><th>Time (UTC)</th><th>Status</th><th>Duration</th><th>User ID</th><th>Source IP</th><th>IP registration country</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
                <td><time dateTime={item.time} title={utc(item.time)}>{item.time.slice(11, 19)}</time></td>
                <td>{item.status}</td><td>{duration(item.durationMs)}</td>
                <td>{item.userId ? <code>{item.userId}</code> : "Unidentified"}</td>
                <td>{item.ip ? <code>{item.ip}</code> : "Unavailable"}</td><td>{item.country || "Unavailable"}</td>
            </tr>)}</tbody>
        </table></div>
        <Pagination page={page} pageSize={pageSize} total={total} label="Request pages" select={selectPage} />
    </>;
}

function RequestReport({ filters }: { filters: string }) {
    const [page, setPage] = useState(1);
    const [snapshot, setSnapshot] = useState("");
    const [opened, setOpened] = useState("");
    const [detailPage, setDetailPage] = useState(1);
    const params = new URLSearchParams(filters);
    params.set("page", String(page));
    if (snapshot) params.set("asOf", snapshot);

    const query = useAdminRequests(params);
    if (query.error || !query.data) return <CloudStatus error={query.error} retry={query.refetch} />;
    const { asOf, requests, serverErrors, meanMs, minutes, endpoints, pageSize, totalEndpoints } = query.data;

    function selectEndpointPage(next: number) {
        setSnapshot(asOf);
        setPage(next);
        setOpened("");
    }

    function resumeLive() {
        setPage(1);
        setDetailPage(1);
        setSnapshot("");
        setOpened("");
    }

    return <>
        <div className="cloud-sample">
            <span>{snapshot ? "Snapshot" : "Updated"} <time dateTime={asOf}>{utc(asOf)}</time></span>
            {snapshot && <button className="cloud-signout" onClick={resumeLive}>Return to live view</button>}
        </div>
        <dl className="cloud-totals">
            <div><dt>Requests</dt><dd>{requests.toLocaleString()}</dd></div>
            <div><dt>Server errors</dt><dd>{serverErrors.toLocaleString()}</dd></div>
            <div><dt>Mean duration</dt><dd>{duration(meanMs)}</dd></div>
        </dl>
        <section className="cloud-report"><h2>Requests per minute</h2><RequestChart minutes={minutes} /></section>
        <section className="cloud-report"><h2>Requests by API</h2>
            {endpoints.length ? <table className="cloud-table cloud-routes">
                <caption>Select a route to view its requests.</caption>
                <colgroup><col className="cloud-route-column" /><col /><col /><col /></colgroup>
                <thead><tr><th>Method and route</th><th>Requests</th><th>5xx</th><th>Mean</th></tr></thead>
                <tbody>{endpoints.map(endpoint => {
                    const key = endpoint.method + " " + endpoint.route;
                    const open = opened === key;
                    const id = "details-" + encodeURIComponent(key);
                    const detailParams = new URLSearchParams(params);
                    detailParams.set("asOf", asOf);
                    detailParams.set("method", endpoint.method);
                    detailParams.set("route", endpoint.route);
                    detailParams.set("page", String(detailPage));

                    return <Fragment key={key}>
                        <tr className="cloud-request-row" onClick={() => { setOpened(open ? "" : key); setDetailPage(1); }}>
                            <th scope="row"><button className="cloud-disclosure" type="button" aria-expanded={open} aria-controls={id}>
                                <code>{key}</code></button></th>
                            <td>{endpoint.requests.toLocaleString()}</td><td>{endpoint.serverErrors.toLocaleString()}</td>
                            <td>{duration(endpoint.meanMs)}</td>
                        </tr>
                        <tr id={id} hidden={!open}><td colSpan={4} className="cloud-detail">
                            {open && <RequestList params={detailParams} selectPage={next => { setSnapshot(asOf); setDetailPage(next); }} />}
                        </td></tr>
                    </Fragment>;
                })}</tbody>
            </table> : <p>No requests match these filters.</p>}
            <Pagination page={page} pageSize={pageSize} total={totalEndpoints} label="API pages" select={selectEndpointPage} />
            <p className="cloud-source">IP registration data from <a className="cloud-link" href="https://www.nro.net/">NRO</a>
                {" · "}<a className="cloud-link" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
        </section>
    </>;
}

export default function CloudRequests() {
    const [filters, setFilters] = useState("windowMinutes=15");
    return <>
        <div className="cloud-title"><h1>API requests</h1></div>
        <RequestFilters apply={setFilters} />
        <RequestReport key={filters} filters={filters} />
    </>;
}
