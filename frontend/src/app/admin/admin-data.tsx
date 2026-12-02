"use client";

import Link from "next/link";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { isApiError } from "@/lib/api/api-erros";
import { useCloudRequest } from "./admin-session";

export type Overview = {
    checkedAt: string;
    services: {
        name: string; ready: number | null; desired: number | null;
        pods: { name: string; node: string | null; startedAt: string | null; restarts: number | null }[] | null;
    }[];
    databaseOk: boolean;
    releases: { frontend: string | null; backend: string | null };
    backup: {
        schedule: string | null; timeZone: string | null; lastSuccess: string | null;
        lastScheduled: string | null; suspended: boolean | null;
        volumePhase: string | null; volumeCapacity: string | null;
        history: {
            name: string; status: "Succeeded" | "Failed" | "Running" | "Pending";
            startedAt: string | null; finishedAt: string | null; durationSeconds: number | null;
        }[] | null;
    };
    insightsUrl: string;
    actionsUrl: string;
};

export type Requests = {
    since: string; asOf: string; windowMinutes: number;
    requests: number; serverErrors: number; meanMs: number | null;
    minutes: { minute: string; requests: number }[];
    endpoints: { method: string; route: string; requests: number; serverErrors: number; meanMs: number }[];
    page: number; pageSize: number; totalEndpoints: number;
};

export type RequestDetails = {
    page: number; pageSize: number; total: number;
    items: {
        id: string; time: string; status: number; durationMs: number;
        userId: string | null; ip: string | null; country: string | null;
    }[];
};

export function useAdminOverview() {
    const read = useCloudRequest();
    return useQuery({
        queryKey: ["admin", "overview"],
        queryFn: ({ signal }) => read<Overview>("overview", signal),
        refetchInterval: 30000,
    });
}

function useRequestReport<T>(path: string, live: boolean) {
    const read = useCloudRequest();
    return useQuery({
        queryKey: ["admin", path],
        queryFn: ({ signal }) => read<T>(path, signal),
        placeholderData: keepPreviousData,
        refetchInterval: live ? 30000 : false,
        staleTime: live ? 0 : Infinity,
    });
}

export function useAdminRequests(params = new URLSearchParams()) {
    return useRequestReport<Requests>("requests?" + params, !params.has("asOf"));
}

export function useRequestDetails(params: URLSearchParams) {
    return useRequestReport<RequestDetails>("requests/details?" + params, false);
}

export function CloudStatus({ error, retry }: { error: unknown; retry: () => void }) {
    if (isApiError(error) && error.status === 403) {
        return <div className="cloud-panel cloud-feedback" role="alert"><strong>Administrator access required</strong>
            <p>Your Bonvoy account does not have access to Bonvoy Admin.</p><Link href="/">Return to Bonvoy →</Link></div>;
    }
    if (error) {
        return <div className="cloud-panel cloud-feedback" role="alert"><CircleAlert size={17} aria-hidden="true" /><p>{isApiError(error) ? error.message : "Could not load this data."}</p>
            <button type="button" className="button button-secondary" onClick={retry}>Try again</button></div>;
    }
    return <p className="cloud-feedback" role="status"><LoaderCircle size={16} className="cloud-spinner" aria-hidden="true" />Loading…</p>;
}

const timestamp = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function utc(value: string) {
    return timestamp.format(new Date(value)) + " UTC";
}

export function duration(value: number | null) {
    return value === null ? "—" : value.toLocaleString() + " ms";
}
