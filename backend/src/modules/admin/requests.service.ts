import type { Express, NextFunction, Request, Response, Router } from "express";
import { pathToRegexp } from "path-to-regexp";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { getClientIp, getIpCountry } from "./request-origin.js";
import type { DetailFilters, RequestFilters } from "./requests.schema.js";

const minuteMs = 60_000;
const pageSize = 20;
const routes: { template: string; pattern: RegExp; methods: Set<string> }[] = [];

// Register the same templates Express serves so an early 401 can still be grouped by endpoint.
export function mountMonitoredRouter(app: Express, prefix: string, router: Router) {
    app.use(prefix, router);
    for (const { route } of router.stack) {
        if (!route || typeof route.path !== "string") continue;
        const template = (prefix + route.path).replace(/\/$/, "");
        const methods = new Set(route.stack.map(layer => layer.method.toUpperCase()));
        if (methods.has("GET")) methods.add("HEAD");
        routes.push({ template, pattern: pathToRegexp(template).regexp, methods });
    }
}

export function recordApiRequest(req: Request, res: Response, next: NextFunction) {
    const path = req.path.toLowerCase();
    if (path === "/admin" || path.startsWith("/admin/")) return next();
    const started = performance.now();
    const pathname = "/api" + req.path;

    res.once("finish", () => {
        // Only registered templates are stored, even if an unknown URL contains private data.
        const match = routes.find(route => route.methods.has(req.method) && route.pattern.test(pathname));
        const route = match?.template ?? "(unmatched)";
        void prisma.apiRequestLog.create({
            data: {
                method: req.method, route, status: res.statusCode,
                durationMs: Math.round(performance.now() - started),
                userId: req.auth?.userId ?? res.locals.metricsUserId ?? null,
                ip: getClientIp(req),
            },
            select: { id: true },
        }).catch(() => console.warn("Could not save an API request log."));
    });
    next();
}

function requestWindow(filters: RequestFilters) {
    const asOf = filters.asOf ? new Date(filters.asOf) : new Date();
    const since = new Date(asOf.getTime() - filters.windowMinutes * minuteMs);
    const conditions = [Prisma.sql`completed_at >= ${since} AND completed_at < ${asOf}`];
    if (filters.method) conditions.push(Prisma.sql`method = ${filters.method}`);
    if (filters.status) conditions.push(Prisma.sql`status = ${filters.status}`);
    if (filters.outcome === "success") conditions.push(Prisma.sql`status < 400`);
    if (filters.outcome === "failure") conditions.push(Prisma.sql`status >= 400`);
    return { since, asOf, where: Prisma.join(conditions, " AND ") };
}

type EndpointStats = {
    method: string; route: string; requests: number; serverErrors: number; durationMs: number;
};

export async function getRequestMetrics(filters: RequestFilters) {
    const { since, asOf, where } = requestWindow(filters);
    const [groups, traffic] = await prisma.$transaction([
        prisma.$queryRaw<EndpointStats[]>`
            SELECT method, route, COUNT(*)::int AS requests,
                   (COUNT(*) FILTER (WHERE status >= 500))::int AS "serverErrors",
                   SUM(duration_ms)::float8 AS "durationMs"
            FROM api_request_logs WHERE ${where}
            GROUP BY method, route ORDER BY requests DESC, method, route`,
        prisma.$queryRaw<{ minute: Date; requests: number }[]>`
            SELECT date_bin(INTERVAL '1 minute', completed_at, ${since}::timestamptz) AS minute,
                   COUNT(*)::int AS requests
            FROM api_request_logs WHERE ${where}
            GROUP BY minute`,
    ], { isolationLevel: "RepeatableRead" });

    const counts = new Map(traffic.map(row => [row.minute.getTime(), row.requests]));
    const minutes = Array.from({ length: filters.windowMinutes }, (_, i) => {
        const minute = since.getTime() + i * minuteMs;
        return { minute: new Date(minute), requests: counts.get(minute) ?? 0 };
    });
    const requests = groups.reduce((sum, group) => sum + group.requests, 0);
    const serverErrors = groups.reduce((sum, group) => sum + group.serverErrors, 0);
    const duration = groups.reduce((sum, group) => sum + group.durationMs, 0);
    const offset = (filters.page - 1) * pageSize;
    const endpoints = groups.slice(offset, offset + pageSize).map(({ durationMs, ...group }) => ({
        ...group, meanMs: Math.round(durationMs / group.requests),
    }));

    return {
        since, asOf, windowMinutes: filters.windowMinutes, requests, serverErrors,
        meanMs: requests ? Math.round(duration / requests) : null, minutes, endpoints,
        page: filters.page, pageSize, totalEndpoints: groups.length,
    };
}

type RequestDetail = {
    id: string; time: Date; method: string; route: string; status: number;
    durationMs: number; userId: string | null; ip: string | null;
};

export async function getRequestDetails(filters: DetailFilters) {
    const { where, asOf } = requestWindow(filters);
    const endpoint = Prisma.sql`${where} AND route = ${filters.route}`;
    const offset = (filters.page - 1) * pageSize;
    const [counts, rows] = await prisma.$transaction([
        prisma.$queryRaw<{ total: number }[]>`
            SELECT COUNT(*)::int AS total FROM api_request_logs WHERE ${endpoint}`,
        prisma.$queryRaw<RequestDetail[]>`
            SELECT id, completed_at AS time, method, route, status, duration_ms AS "durationMs",
                   user_id AS "userId", ip
            FROM api_request_logs WHERE ${endpoint}
            ORDER BY completed_at DESC, id DESC LIMIT ${pageSize} OFFSET ${offset}`,
    ], { isolationLevel: "RepeatableRead" });

    return {
        asOf, page: filters.page, pageSize, total: counts[0].total,
        items: rows.map(row => ({ ...row, country: getIpCountry(row.ip) })),
    };
}
