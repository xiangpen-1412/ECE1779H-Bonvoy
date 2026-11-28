"use client";

import { Fragment, useState } from "react";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, Clock3, FilterX, Pause, RotateCcw, TriangleAlert } from "lucide-react";
import { CloudStatus, duration, useAdminRequests, useRequestDetails, utc, type Requests } from "../admin-data";
import "./requests.css";

const defaultFilters = { windowMinutes: "15", method: "", outcome: "", status: "" };
type Filters = typeof defaultFilters;

function Choices({ label, options, value, select }: {
    label: string; options: [string, string][]; value: string; select: (value: string) => void;
}) {
    return <fieldset className="rq-field">
        <legend>{label}</legend>
        <div className="rq-choices">{options.map(([key, text]) =>
            <button key={key} type="button" aria-pressed={value === key} onClick={() => select(key)}>{text}</button>
        )}</div>
    </fieldset>;
}

function RequestFilters({ filters, apply }: { filters: Filters; apply: (value: Filters) => void }) {
    const [draft, setDraft] = useState(filters.status);
    const [showError, setShowError] = useState(false);
    const validCode = (value: string) => /^[1-5][0-9]{2}$/.test(value);
    const changed = draft !== "" || Object.entries(defaultFilters).some(([key, value]) => filters[key as keyof Filters] !== value);

    function change(key: keyof Filters, value: string) {
        if (filters[key] !== value) apply({ ...filters, [key]: value });
    }

    function editStatus(value: string) {
        setDraft(value);
        setShowError(value.length === 3 && !validCode(value));
        if (!value || validCode(value)) change("status", value);
        else if (filters.status) change("status", "");
    }

    function reset() {
        setDraft("");
        setShowError(false);
        apply(defaultFilters);
    }

    return <div className="rq-filters" role="group" aria-label="Request filters">
        <Choices label="Time range" options={[["5", "5 min"], ["10", "10 min"], ["15", "15 min"]]}
            value={filters.windowMinutes} select={value => change("windowMinutes", value)} />
        <div className="rq-field">
            <label htmlFor="rq-method">Method</label>
            <div className="rq-select">
                <select id="rq-method" value={filters.method} onChange={e => change("method", e.target.value)}>
                    <option value="">All methods</option>
                    {["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map(method => <option key={method}>{method}</option>)}
                </select><ChevronDown size={14} aria-hidden="true" />
            </div>
        </div>
        <Choices label="Outcome" options={[["", "All"], ["success", "Success"], ["failure", "Failure"]]}
            value={filters.outcome} select={value => change("outcome", value)} />
        <div className="rq-field">
            <label htmlFor="rq-status">Status code</label>
            <input id="rq-status" value={draft} type="text" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false}
                maxLength={3} placeholder="Any code" aria-invalid={showError} aria-describedby={showError ? "rq-code-hint" : undefined}
                onChange={event => editStatus(event.target.value)} onBlur={() => setShowError(!!draft && !validCode(draft))}
                onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            {showError && <span className="rq-error" id="rq-code-hint">Enter 100–599</span>}
        </div>
        <button type="button" className="rq-reset" disabled={!changed} onClick={reset}><RotateCcw size={14} aria-hidden="true" />Reset filters</button>
    </div>;
}

function RequestChart({ minutes }: { minutes: Requests["minutes"] }) {
    const max = Math.max(0, ...minutes.map(sample => sample.requests));
    const ceiling = max < 2 ? 2 : Math.ceil(max / 2) * 2;
    const width = 1000, height = 106;
    const points = minutes.map((minute, index) => {
        const x = minutes.length > 1 ? index * width / (minutes.length - 1) : width / 2;
        return x + "," + (height - minute.requests * height / ceiling);
    }).join(" ");
    const ticks = [...new Set([0, Math.floor((minutes.length - 1) / 2), minutes.length - 1])];
    return <figure className="rq-chart">
        <figcaption><span>Requests per minute</span><span>UTC</span></figcaption>
        <div className="rq-chart-body">
            <div className="rq-scale" aria-hidden="true"><span>{ceiling.toLocaleString()}</span><span>{(ceiling / 2).toLocaleString()}</span><span>0</span></div>
            <div className="rq-plot">
                <svg viewBox="0 -2 1000 110" preserveAspectRatio="none" role="img" aria-label={"Requests per minute. Peak: " + max + "."}>
                    <defs><linearGradient id="rq-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4e8267" stopOpacity=".19" /><stop offset="100%" stopColor="#4e8267" stopOpacity=".025" /></linearGradient></defs>
                    <path d="M0 0H1000 M0 53H1000 M0 106H1000" stroke="#dce5dd" strokeDasharray="3 4" fill="none" vectorEffect="non-scaling-stroke" />
                    {max > 0 && <polygon points={"0,106 " + points + " 1000,106"} fill="url(#rq-fill)" />}
                    {minutes.length > 1 && <polyline points={points} fill="none" stroke="#34684e" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
                    {minutes.length === 1 && <line x1="495" x2="505" y1={height - max * height / ceiling} y2={height - max * height / ceiling} stroke="#34684e" strokeWidth="3" vectorEffect="non-scaling-stroke" />}
                </svg>
                {!max && <span className="rq-quiet">No traffic in this window</span>}
            </div>
        </div>
        {!!minutes.length && <div className="rq-axis" aria-hidden="true">{ticks.map(i => <span key={i}>{minutes[i].minute.slice(11, 16)}</span>)}</div>}
    </figure>;
}

function RequestSummary({ data }: { data: Requests }) {
    return <section className="rq-panel rq-summary" aria-label="Request activity">
        <dl className="rq-metrics">
            <div><dt><Activity size={18} aria-hidden="true" />Requests</dt><dd>{data.requests.toLocaleString()}</dd></div>
            <div><dt><TriangleAlert size={18} aria-hidden="true" />Server errors</dt><dd>{data.serverErrors.toLocaleString()}</dd></div>
            <div><dt><Clock3 size={18} aria-hidden="true" />Mean duration</dt><dd>{data.meanMs == null ? "—" : <>{data.meanMs.toLocaleString()} <small>ms</small></>}</dd></div>
        </dl>
        <RequestChart minutes={data.minutes} />
    </section>;
}

function Pagination({ page, pageSize, total, label, select }: {
    page: number; pageSize: number; total: number; label: string; select: (next: number) => void;
}) {
    const pages = Math.ceil(total / pageSize);
    if (pages <= 1) return null;
    return <nav className="rq-pager" aria-label={label}>
        <button type="button" disabled={page === 1} onClick={() => select(page - 1)}><ChevronLeft size={14} aria-hidden="true" />Previous</button>
        <span>Page {page} of {pages}</span>
        <button type="button" disabled={page >= pages} onClick={() => select(page + 1)}>Next<ChevronRight size={14} aria-hidden="true" /></button>
    </nav>;
}

function RequestList({ params, selectPage }: { params: URLSearchParams; selectPage: (next: number) => void }) {
    const query = useRequestDetails(params);
    if (query.error || !query.data) return <CloudStatus error={query.error} retry={query.refetch} />;
    const { items, page, pageSize, total } = query.data;
    if (!items.length) return <p className="rq-empty-detail">No matching requests.</p>;

    return <div className="rq-detail-body" aria-busy={query.isPlaceholderData}>
        <div className="rq-detail-title"><h3>Request details</h3><span>{query.isPlaceholderData ? "Updating…" : "Newest first"}</span></div>
        <div inert={query.isPlaceholderData}>
        <table className="rq-log" aria-label="Requests, newest first">
            <thead><tr><th>Time (UTC)</th><th>Status</th><th>Duration</th><th>User ID</th><th>Source IP</th><th>IP registration country</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
                <td data-label="Time (UTC)"><time dateTime={item.time} title={utc(item.time)}>{item.time.slice(11, 19)}</time></td>
                <td data-label="Status"><span className="rq-code" data-series={Math.floor(item.status / 100)}>{item.status}</span></td>
                <td data-label="Duration">{duration(item.durationMs)}</td>
                <td data-label="User ID">{item.userId ? <code>{item.userId}</code> : "Unidentified"}</td>
                <td data-label="Source IP">{item.ip ? <code>{item.ip}</code> : "Unavailable"}</td>
                <td data-label="IP registration country">{item.country || "Unavailable"}</td>
            </tr>)}</tbody>
        </table>
        <Pagination page={page} pageSize={pageSize} total={total} label="Request pages" select={selectPage} />
        </div>
    </div>;
}

export default function CloudRequests() {
    const [filters, setFilters] = useState(defaultFilters);
    const [page, setPage] = useState(1);
    const [snapshot, setSnapshot] = useState("");
    const [opened, setOpened] = useState("");
    const [detailPage, setDetailPage] = useState(1);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    params.set("page", String(page));
    if (snapshot) params.set("asOf", snapshot);
    const query = useAdminRequests(params);
    const data = query.data;

    function resumeLive() {
        setPage(1);
        setDetailPage(1);
        setSnapshot("");
        setOpened("");
    }

    function changeFilters(next: Filters) {
        setFilters(next);
        resumeLive();
    }

    return <div className="rq-page">
        <div className="cloud-title rq-title"><h1>API requests</h1>
            {data && <div className="rq-updated" aria-busy={query.isPlaceholderData}>
                <span className="rq-live" data-paused={!!snapshot}>{snapshot ? <Pause size={11} aria-hidden="true" /> : <i aria-hidden="true" />}{snapshot ? "Snapshot" : "Live"}</span>
                <time dateTime={data.asOf} title={utc(data.asOf)}>{query.isPlaceholderData ? "Updating…" : (snapshot ? "As of " : "Updated ") + utc(data.asOf)}</time>
                {snapshot && <button type="button" className="rq-return" onClick={resumeLive}>Return to live view</button>}
            </div>}
        </div>
        <RequestFilters filters={filters} apply={changeFilters} />
        {query.error || !data ? <div className="rq-pending"><CloudStatus error={query.error} retry={query.refetch} /></div> : <div className="rq-results" aria-busy={query.isPlaceholderData} inert={query.isPlaceholderData}>
            <RequestSummary data={data} />
            <section className="rq-panel rq-routes">
                <header className="rq-routes-title"><h2>Requests by API</h2><span>{data.totalEndpoints.toLocaleString()} {data.totalEndpoints === 1 ? "endpoint" : "endpoints"}</span></header>
                {data.endpoints.length ? <table className="rq-table" aria-label="Requests by API">
                    <colgroup><col className="rq-route-col" /><col /><col /><col /></colgroup>
                    <thead><tr><th>Method and route</th><th aria-label="Requests"><span className="rq-count-wide">Requests</span><span className="rq-count-small">Count</span></th><th><abbr title="HTTP server errors">5xx</abbr></th><th>Mean</th></tr></thead>
                    <tbody>{data.endpoints.map(endpoint => {
                        const key = endpoint.method + " " + endpoint.route;
                        const open = opened === key;
                        const id = "details-" + encodeURIComponent(key);
                        const detailParams = new URLSearchParams(params);
                        detailParams.set("asOf", data.asOf);
                        detailParams.set("method", endpoint.method);
                        detailParams.set("route", endpoint.route);
                        detailParams.set("page", String(detailPage));
                        function toggleEndpoint() { setOpened(open ? "" : key); setDetailPage(1); }

                        return <Fragment key={key}>
                            <tr className="rq-route" data-open={open} onClick={toggleEndpoint}>
                                <th scope="row"><button type="button" className="rq-disclosure" aria-label={key} aria-controls={id} aria-expanded={open}>
                                    <ChevronRight size={15} aria-hidden="true" /><span className="rq-method" data-method={endpoint.method}>{endpoint.method}</span>
                                    <code>{endpoint.route}</code></button></th>
                                <td>{endpoint.requests.toLocaleString()}</td><td data-errors={endpoint.serverErrors > 0}>{endpoint.serverErrors.toLocaleString()}</td><td>{duration(endpoint.meanMs)}</td>
                            </tr>
                            <tr id={id} hidden={!open}><td colSpan={4} className="rq-expanded">
                                {open && <RequestList params={detailParams} selectPage={next => { setSnapshot(data.asOf); setDetailPage(next); }} />}
                            </td></tr>
                        </Fragment>;
                    })}</tbody>
                </table> : <div className="rq-empty"><FilterX size={22} aria-hidden="true" /><p>No requests match these filters.</p></div>}
                <Pagination page={data.page} pageSize={data.pageSize} total={data.totalEndpoints} label="API pages"
                    select={next => { setSnapshot(data.asOf); setPage(next); setOpened(""); setDetailPage(1); }} />
            </section>
            <p className="rq-source">IP registration data from <a href="https://www.nro.net/">NRO</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
        </div>}
    </div>;
}
