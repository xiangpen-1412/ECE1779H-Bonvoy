import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";
import { tasteApi, tasteKey, type TasteItem, type TasteKind } from "./taste-api";

const batchSize = 20;

export function comparisonQueryOptions(viewerId: string, kind: TasteKind, id: string) {
    return queryOptions({
        queryKey: [...tasteKey(viewerId), "comparison", kind, id],
        queryFn: ({ signal }) => tasteApi.comparison(kind, id, signal),
        staleTime: 30_000,
        retry: false,
    });
}

export function useDestinationMatches(viewerId: string | null, ids: string[]) {
    const batches: string[][] = [];
    for (let index = 0; index < ids.length; index += batchSize) {
        batches.push(ids.slice(index, index + batchSize).sort());
    }
    const results = useQueries({
        queries: batches.map(batch => ({
            queryKey: [...tasteKey(viewerId), "destinations", batch],
            queryFn: ({ signal }: { signal: AbortSignal }) => tasteApi.destinations(batch, signal),
            enabled: Boolean(viewerId),
        })),
    });
    return new Map(results.flatMap(result => result.data?.items ?? []).map(item => [item.id, item]));
}

export function useTasteItem(viewerId: string | null, kind: TasteItem["kind"], id: string) {
    return useQuery({
        queryKey: [...tasteKey(viewerId), kind, id],
        queryFn: async ({ signal }) => {
            if (kind === "restaurant") return tasteApi.restaurant(id, signal);
            const result = await tasteApi.destinations([id], signal);
            return result.items[0] ?? null;
        },
        enabled: Boolean(viewerId),
    });
}
