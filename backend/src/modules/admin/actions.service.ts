import { AppError } from "../../common/errors/app-error.js";

// Cache only successful responses, briefly and with a bounded number of entries.
const cache = new Map<string, { expires: number; data: unknown }>();
export function actionsRepository() {
    const repo = process.env.ADMIN_GITHUB_REPOSITORY || "xiangpen-1412/ECE1779H-Bonvoy";
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new AppError({ statusCode: 503, code: "GITHUB_NOT_CONFIGURED", message: "GitHub repository configuration is invalid." });
    return repo;
}
async function github<T>(path: string): Promise<T> {
    const repo = actionsRepository();
    const key = repo + path;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.data as T;
    const token = process.env.ADMIN_GITHUB_TOKEN;
    let response: Response;
    try {
        response = await fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
            headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "Bonvoy-Admin", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            signal: AbortSignal.timeout(8000), redirect: "error",
        });
    } catch {
        throw new AppError({ statusCode: 503, code: "GITHUB_UNAVAILABLE", message: "GitHub could not be reached. Try again shortly." });
    }
    if (!response.ok) {
        const message = response.status === 401 || response.status === 404
            ? "GitHub data is unavailable. Check the repository and the server's Actions read permission."
            : response.status === 403 || response.status === 429
                ? "GitHub access was denied or its rate limit was reached. Try again later or check Actions read permission."
                : "GitHub is temporarily unavailable.";
        throw new AppError({ statusCode: 503, code: "GITHUB_UNAVAILABLE", message });
    }
    const data = await response.json() as T;
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 15000, data });
    return data;
}
type Run = {
    id: number; name: string; display_title: string; run_number: number; run_attempt: number;
    head_branch: string; head_sha: string; event: string; status: string; conclusion: string | null;
    created_at: string; updated_at: string; run_started_at: string | null;
    actor: { login: string } | null; html_url: string;
};
export async function listActionRuns(page: number, status: string, branch: string) {
    const params = new URLSearchParams({ page: String(page), per_page: "20" });
    if (status) params.set("status", status);
    if (branch) params.set("branch", branch);
    const data = await github<{ total_count: number; workflow_runs: Run[] }>(`runs?${params}`);
    // GitHub caps filtered searches at 1,000 results; unfiltered history remains pageable.
    const filtered = Boolean(status || branch);
    return { repository: actionsRepository(), page, pageSize: 20, total: data.total_count,
        accessibleTotal: filtered ? Math.min(data.total_count, 1000) : data.total_count,
        items: data.workflow_runs.map(run => ({ id: run.id, name: run.name, title: run.display_title,
            number: run.run_number, attempt: run.run_attempt, branch: run.head_branch, sha: run.head_sha,
            event: run.event, status: run.status, conclusion: run.conclusion, createdAt: run.created_at,
            startedAt: run.run_started_at, updatedAt: run.updated_at, actor: run.actor?.login ?? null,
            url: `https://github.com/${actionsRepository()}/actions/runs/${run.id}`,
        })) };
}
type Job = { id: number; name: string; status: string; conclusion: string | null;
    started_at: string | null; completed_at: string | null;
    steps?: { number: number; name: string; status: string; conclusion: string | null }[] };
export async function listActionJobs(id: string, page: number) {
    const data = await github<{ total_count: number; jobs: Job[] }>(`runs/${id}/jobs?per_page=100&page=${page}&filter=latest`);
    return { page, pageSize: 100, total: data.total_count, items: data.jobs.map(job => ({
        id: job.id, name: job.name, status: job.status, conclusion: job.conclusion,
        startedAt: job.started_at, finishedAt: job.completed_at, steps: job.steps ?? [],
    })) };
}
