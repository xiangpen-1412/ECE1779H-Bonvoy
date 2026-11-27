import { readFile } from "node:fs/promises";
import { get } from "node:https";

import { prisma } from "../../lib/prisma.js";

type ClusterResource = {
    metadata?: { generation?: number; uid?: string };
    spec?: {
        replicas?: number;
        template?: { spec?: { containers: { name: string; image: string }[] } };
        schedule?: string;
        timeZone?: string;
        suspend?: boolean;
    };
    status?: {
        observedGeneration?: number;
        readyReplicas?: number;
        updatedReplicas?: number;
        replicas?: number;
        phase?: string;
        capacity?: { storage?: string };
        lastScheduleTime?: string;
        lastSuccessfulTime?: string;
    };
};

type Pod = {
    metadata: { name: string; labels?: { app?: string } };
    spec: { nodeName?: string };
    status?: {
        startTime?: string;
        containerStatuses?: { name: string; restartCount: number }[];
    };
};

type BackupJob = {
    metadata: {
        name: string;
        creationTimestamp: string;
        ownerReferences?: { kind: string; uid: string; controller?: boolean }[];
    };
    status?: {
        startTime?: string;
        completionTime?: string;
        conditions?: { type: string; status: string; lastTransitionTime?: string }[];
    };
};

const serviceAccount = "/var/run/secrets/kubernetes.io/serviceaccount";

async function readResource<T = ClusterResource>(path: string): Promise<T | null> {
    const hostname = process.env.KUBERNETES_SERVICE_HOST;
    if (!hostname) return null;

    try {
        const [ca, token] = await Promise.all([
            readFile(`${serviceAccount}/ca.crt`),
            readFile(`${serviceAccount}/token`, "utf8"),
        ]);
        return await new Promise<T | null>((resolve, reject) => {
            const request = get({
                hostname, port: process.env.KUBERNETES_SERVICE_PORT_HTTPS || 443,
                path, ca, headers: { Authorization: `Bearer ${token.trim()}` },
                signal: AbortSignal.timeout(4000),
            }, (response) => {
                response.on("error", reject);
                if (response.statusCode !== 200) {
                    response.resume();
                    resolve(null);
                    return;
                }
                let json = "";
                response.setEncoding("utf8");
                response.on("data", (part: string) => { json += part; });
                response.on("end", () => {
                    try { resolve(JSON.parse(json)); } catch (error) { reject(error); }
                });
            });
            request.on("error", reject);
        });
    } catch {
        return null;
    }
}

function service(name: string, app: string, resource: ClusterResource | null, pods?: Pod[]) {
    return {
        name,
        ready: resource ? resource.status?.readyReplicas ?? 0 : null,
        desired: resource?.spec?.replicas ?? null,
        pods: pods?.filter(pod => pod.metadata.labels?.app === app).map(pod => ({
            name: pod.metadata.name,
            node: pod.spec.nodeName ?? null,
            startedAt: pod.status?.startTime ?? null,
            restarts: pod.status?.containerStatuses?.find(container => container.name === app)?.restartCount ?? null,
        })) ?? null,
    };
}

function backupHistory(jobs: BackupJob[] | undefined, cronUid: string | undefined, checkedAt: Date) {
    if (!jobs || !cronUid) return null;

    return jobs
        .filter(job => job.metadata.ownerReferences?.some(owner =>
            owner.controller && owner.kind === "CronJob" && owner.uid === cronUid
        ))
        .sort((a, b) => b.metadata.creationTimestamp.localeCompare(a.metadata.creationTimestamp))
        .map(job => {
            const startedAt = job.status?.startTime ?? null;
            const terminal = job.status?.conditions?.find(condition =>
                condition.status === "True" && (condition.type === "Complete" || condition.type === "Failed")
            );
            const finishedAt = job.status?.completionTime ?? terminal?.lastTransitionTime ?? null;
            let status = startedAt ? "Running" : "Pending";
            if (terminal?.type === "Failed") status = "Failed";
            else if (terminal?.type === "Complete" || job.status?.completionTime) status = "Succeeded";

            const end = finishedAt ? Date.parse(finishedAt) : status === "Running" ? checkedAt.getTime() : null;
            const durationSeconds = startedAt && end !== null ? Math.max(0, Math.floor((end - Date.parse(startedAt)) / 1000)) : null;
            return { name: job.metadata.name, status, startedAt, finishedAt, durationSeconds };
        });
}

function deployedTag(deployment: ClusterResource | null, container: string) {
    const desired = deployment?.spec?.replicas;
    const status = deployment?.status;
    if (!desired || !status || status.observedGeneration !== deployment?.metadata?.generation) return null;
    if (status.updatedReplicas !== desired || status.readyReplicas !== desired || status.replicas !== desired) {
        return null;
    }
    const image = deployment?.spec?.template?.spec?.containers.find((item) => item.name === container)?.image;
    return image?.split("/").pop()?.split(":").pop() ?? null;
}

export async function getCloudOverview() {
    const apps = "/apis/apps/v1/namespaces/bonvoy";
    const podFilter = new URLSearchParams({ labelSelector: "app in (frontend,backend,nginx,postgres)" });
    const [frontend, backend, nginx, postgres, volume, cron, pods, jobs, databaseOk] = await Promise.all([
        readResource(`${apps}/deployments/frontend`),
        readResource(`${apps}/deployments/backend`),
        readResource(`${apps}/deployments/nginx`),
        readResource(`${apps}/statefulsets/postgres`),
        readResource("/api/v1/namespaces/bonvoy/persistentvolumeclaims/postgres-data"),
        readResource("/apis/batch/v1/namespaces/bonvoy/cronjobs/postgres-backup"),
        readResource<{ items: Pod[] }>(`/api/v1/namespaces/bonvoy/pods?${podFilter}`),
        readResource<{ items: BackupJob[] }>("/apis/batch/v1/namespaces/bonvoy/jobs"),
        prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
    ]);

    const checkedAt = new Date();
    return {
        checkedAt: checkedAt.toISOString(),
        services: [
            service("Frontend", "frontend", frontend, pods?.items),
            service("Backend", "backend", backend, pods?.items),
            service("Nginx", "nginx", nginx, pods?.items),
            service("PostgreSQL", "postgres", postgres, pods?.items),
        ],
        databaseOk,
        releases: { frontend: deployedTag(frontend, "frontend"), backend: deployedTag(backend, "backend") },
        backup: {
            schedule: cron?.spec?.schedule ?? null,
            timeZone: cron?.spec?.timeZone ?? null,
            suspended: cron ? cron.spec?.suspend ?? false : null,
            lastScheduled: cron?.status?.lastScheduleTime ?? null,
            lastSuccess: cron?.status?.lastSuccessfulTime ?? null,
            volumePhase: volume?.status?.phase ?? null,
            volumeCapacity: volume?.status?.capacity?.storage ?? null,
            history: backupHistory(jobs?.items, cron?.metadata?.uid, checkedAt),
        },
        insightsUrl: "https://cloud.digitalocean.com/kubernetes/clusters/5b7b16c3-a0d6-494b-b2cf-e474c8d4d8d8/insights",
        actionsUrl: "https://github.com/xiangpen-1412/ECE1779H-Bonvoy/actions/workflows/deploy.yaml",
    };
}
