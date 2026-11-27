import { readFile } from "node:fs/promises";
import { get } from "node:https";

import { prisma } from "../../lib/prisma.js";

type ClusterResource = {
    metadata?: { generation?: number };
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

const serviceAccount = "/var/run/secrets/kubernetes.io/serviceaccount";

async function readResource(path: string): Promise<ClusterResource | null> {
    const hostname = process.env.KUBERNETES_SERVICE_HOST;
    if (!hostname) return null;

    try {
        const [ca, token] = await Promise.all([
            readFile(`${serviceAccount}/ca.crt`),
            readFile(`${serviceAccount}/token`, "utf8"),
        ]);
        return await new Promise<ClusterResource | null>((resolve, reject) => {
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

function service(name: string, resource: ClusterResource | null) {
    return {
        name,
        ready: resource ? resource.status?.readyReplicas ?? 0 : null,
        desired: resource?.spec?.replicas ?? null,
    };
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
    const [frontend, backend, nginx, postgres, volume, cron, databaseOk] = await Promise.all([
        readResource(`${apps}/deployments/frontend`),
        readResource(`${apps}/deployments/backend`),
        readResource(`${apps}/deployments/nginx`),
        readResource(`${apps}/statefulsets/postgres`),
        readResource("/api/v1/namespaces/bonvoy/persistentvolumeclaims/postgres-data"),
        readResource("/apis/batch/v1/namespaces/bonvoy/cronjobs/postgres-backup"),
        prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
    ]);

    return {
        checkedAt: new Date().toISOString(),
        services: [service("Frontend", frontend), service("Backend", backend), service("Nginx", nginx), service("PostgreSQL", postgres)],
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
        },
        insightsUrl: "https://cloud.digitalocean.com/kubernetes/clusters/5b7b16c3-a0d6-494b-b2cf-e474c8d4d8d8/insights",
        actionsUrl: "https://github.com/xiangpen-1412/ECE1779H-Bonvoy/actions/workflows/deploy.yaml",
    };
}
