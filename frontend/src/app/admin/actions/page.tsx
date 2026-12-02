"use client";
import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCloudRequest } from "../admin-session";
import { CloudStatus, utc } from "../admin-data";
import { Pager, Status, type Page } from "../admin-controls";

type Run = { id: number; name: string; title: string; number: number; attempt: number; branch: string;
    sha: string; event: string; status: string; conclusion: string | null; createdAt: string;
    startedAt: string | null; updatedAt: string; actor: string | null; url: string };
type Job = { id: number; name: string; status: string; conclusion: string | null; startedAt: string | null;
    finishedAt: string | null; steps: { number: number; name: string; status: string; conclusion: string | null }[] };
function elapsed(start: string | null, end: string | null) {
    if (!start || !end) return "—";
    const seconds = Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
function RunDetails({ run }: { run: Run }) {
    const request = useCloudRequest();
    const [page, setPage] = useState(1);
    const jobs = useQuery({ queryKey: ["admin", "jobs", run.id, page],
        queryFn: ({ signal }) => request<Page<Job>>(`actions/${run.id}/jobs?page=${page}`, signal),
        refetchInterval: run.status !== "completed" ? 15000 : false });
    return <div className="admin-jobs">
        <p className="admin-subtitle">Attempt {run.attempt} · Triggered by {run.actor ?? "unknown"} · <code>{run.sha}</code></p>
        {jobs.error || !jobs.data ? <CloudStatus error={jobs.error} retry={jobs.refetch} /> : <>
            {!jobs.data.items.length && <p>No jobs available yet.</p>}
            {jobs.data.items.map(job => <div className="admin-job" key={job.id}>
                <h3><span>{job.name}</span><Status value={job.conclusion ?? job.status} /></h3>
                <p className="admin-subtitle">Duration: {elapsed(job.startedAt, job.finishedAt)}{job.startedAt && ` · Started ${utc(job.startedAt)}`}</p>
                <ol>{job.steps.map(step => <li key={step.number}><span>{step.number}. {step.name}</span><Status value={step.conclusion ?? step.status} /></li>)}</ol>
            </div>)}
            <Pager data={jobs.data} select={setPage} />
        </>}
        <a className="cloud-link" href={run.url} target="_blank" rel="noreferrer">Open original run and full logs ↗</a>
    </div>;
}
export default function ActionsPage() {
    const request = useCloudRequest();
    const [page, setPage] = useState(1);
    const [status, setStatus] = useState("");
    const [branch, setBranch] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [open, setOpen] = useState<number | null>(null);
    const runs = useQuery({ queryKey: ["admin", "actions", page, status, branchFilter],
        queryFn: ({ signal }) => request<Page<Run> & { repository: string; accessibleTotal: number }>("actions?" + new URLSearchParams({ page: String(page), status, branch: branchFilter }), signal),
        refetchInterval: 30000 });
    return <><header className="cloud-title"><div><h1>GitHub Actions</h1><p className="admin-subtitle">Workflow history, results and job steps.</p></div></header>
        <section className="cloud-panel admin-panel">
            <form className="admin-toolbar" onSubmit={event => { event.preventDefault(); setBranchFilter(branch.trim()); setPage(1); setOpen(null); }}>
                <label>Branch<input placeholder="All branches" value={branch} onChange={event => setBranch(event.target.value)} /></label>
                <label>Result<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); setOpen(null); }}>
                    <option value="">All runs</option>{["success", "failure", "in_progress", "queued", "cancelled", "timed_out"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
                </select></label><button className="button button-primary">Apply filters</button>
                <button className="button button-secondary" type="button" disabled={runs.isFetching} onClick={() => void runs.refetch()}>Refresh</button>
            </form>
            {runs.error || !runs.data ? <CloudStatus error={runs.error} retry={runs.refetch} /> : <>
                <p className="admin-subtitle" style={{ marginBottom: 16 }}>{runs.data.repository} · {runs.data.total.toLocaleString()} runs</p>
                {runs.data.accessibleTotal < runs.data.total && <p className="admin-notice">GitHub limits filtered history to 1,000 results. Clear filters to browse older runs.</p>}
                {!runs.data.items.length ? <p className="admin-empty">No workflow runs match these filters.</p> : <div className="cloud-scroll"><table className="cloud-table admin-table"><thead><tr>
                    <th>Workflow / commit</th><th>Result</th><th>Branch</th><th>Started</th><th>Duration</th>
                </tr></thead><tbody>{runs.data.items.map(run => <Fragment key={run.id}><tr>
                    <td><button className="cloud-disclosure" aria-expanded={open === run.id} aria-controls={`run-${run.id}`} onClick={() => setOpen(open === run.id ? null : run.id)}>{run.title || run.name}</button><small>{run.name} #{run.number} · {run.event}</small></td>
                    <td><Status value={run.conclusion ?? run.status} /></td><td>{run.branch || "—"}<small>{run.sha.slice(0, 7)}</small></td>
                    <td><time>{utc(run.startedAt ?? run.createdAt)}</time></td><td>{run.status === "completed" ? elapsed(run.startedAt, run.updatedAt) : "In progress"}</td>
                </tr><tr id={`run-${run.id}`} hidden={open !== run.id}><td colSpan={5} style={{ padding: 0 }}>{open === run.id && <RunDetails run={run} />}</td></tr></Fragment>)}</tbody></table></div>}
                <Pager data={{ ...runs.data, total: runs.data.accessibleTotal }} select={value => { setPage(value); setOpen(null); }} />
            </>}
        </section></>;
}
