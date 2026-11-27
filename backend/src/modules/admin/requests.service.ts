import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

import { prisma } from "../../lib/prisma.js";
import { getClientIp, getIpCountry } from "./request-origin.js";

const minuteMs = 60_000;
const windowMinutes = 15;
const detailLimit = 50;
const routeMounts = [
    "/taste/comparisons", "/auth", "/user", "/destinations", "/places",
    "/posts", "/comments", "/circles", "/taste",
];

type RouteStats = {
    method: string;
    route: string;
    requests: number;
    serverErrors: number;
    durationMs: number;
};

type RequestDetail = {
    id: string;
    userId: string | null;
    ip: string | null;
    time: string;
    method: string;
    route: string;
    status: number;
    durationMs: number;
};

const buckets = new Map<number, Map<string, RouteStats>>();
const recentRequests: RequestDetail[] = [];

function emptyStats(method: string, route: string): RouteStats {
    return { method, route, requests: 0, serverErrors: 0, durationMs: 0 };
}

export function recordApiRequest(req: Request, res: Response, next: NextFunction) {
    const path = req.path.toLowerCase();
    if (path === "/admin" || path.startsWith("/admin/")) return next();

    const started = performance.now();
    const mount = routeMounts.find((name) => path === name || path.startsWith(name + "/"));

    res.once("finish", () => {
        const finished = new Date();
        const minute = Math.floor(finished.getTime() / minuteMs);
        for (const oldMinute of buckets.keys()) {
            if (oldMinute <= minute - windowMinutes) buckets.delete(oldMinute);
        }
        const bucket = buckets.get(minute) ?? new Map<string, RouteStats>();
        buckets.set(minute, bucket);

        // The matched Express template contains :id, so actual IDs and query strings stay private.
        const template = req.route?.path;
        const route = mount && typeof template === "string"
            ? ("/api" + mount + template).replace(/\/$/, "")
            : "(unmatched)";
        const key = `${req.method} ${route}`;
        const stats = bucket.get(key) ?? emptyStats(req.method, route);
        stats.requests++;
        if (res.statusCode >= 500) stats.serverErrors++;
        const durationMs = performance.now() - started;
        stats.durationMs += durationMs;
        bucket.set(key, stats);

        recentRequests.unshift({
            id: randomUUID(),
            time: finished.toISOString(),
            method: req.method,
            route,
            status: res.statusCode,
            durationMs: Math.round(durationMs),
            userId: req.auth?.userId ?? res.locals.metricsUserId ?? null,
            ip: getClientIp(req),
        });
        if (recentRequests.length > detailLimit) recentRequests.pop();
    });
    next();
}

async function getRecentRequests(since: string) {
    const visible = recentRequests.filter((item) => item.time >= since);
    const userIds = [...new Set(visible.flatMap((item) => item.userId ? [item.userId] : []))];
    const names = new Map<string, string>();
    if (userIds.length) {
        const profiles = await prisma.userProfiles.findMany({
            where: { userId: { in: userIds } },
            select: { userId: true, firstName: true, lastName: true },
        }).catch(() => []);
        for (const profile of profiles) {
            names.set(profile.userId, [profile.firstName, profile.lastName].join(" ").trim());
        }
    }

    return visible.map((item) => ({
        ...item,
        userName: item.userId ? names.get(item.userId) || null : null,
        country: getIpCountry(item.ip),
    }));
}

export async function getRequestMetrics() {
    const asOf = new Date();
    const now = Math.floor(asOf.getTime() / minuteMs);
    const oldest = now - windowMinutes + 1;
    const minutes = [];
    const totals = new Map<string, RouteStats>();
    let requests = 0;
    let serverErrors = 0;
    let totalMs = 0;

    for (let minute = oldest; minute <= now; minute++) {
        let count = 0;
        for (const [key, stats] of buckets.get(minute) ?? []) {
            const total = totals.get(key) ?? emptyStats(stats.method, stats.route);
            total.requests += stats.requests;
            total.serverErrors += stats.serverErrors;
            total.durationMs += stats.durationMs;
            totals.set(key, total);
            count += stats.requests;
            serverErrors += stats.serverErrors;
            totalMs += stats.durationMs;
        }
        minutes.push({ minute: new Date(minute * minuteMs).toISOString(), requests: count });
        requests += count;
    }

    const endpoints = [...totals.values()]
        .sort((a, b) => b.requests - a.requests)
        .map(({ method, route, requests, serverErrors, durationMs }) => ({
            method, route, requests, serverErrors, meanMs: Math.round(durationMs / requests),
        }));

    const since = new Date(oldest * minuteMs).toISOString();
    return {
        since, asOf: asOf.toISOString(), windowMinutes,
        requests, serverErrors, meanMs: requests ? Math.round(totalMs / requests) : null,
        minutes, endpoints,
        recentRequests: await getRecentRequests(since),
    };
}
