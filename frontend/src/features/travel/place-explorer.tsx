"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { travelApi, describeFailure } from "./travel-api";
import { FailureNotice, useViewerId } from "./travel-ui";

export function PlaceExplorer() {
    const [input, setInput] = useState("");
    const [query, setQuery] = useState("");
    const [rating, setRating] = useState("");
    const viewerId = useViewerId();
    const router = useRouter();
    const cache = useQueryClient();
    useEffect(() => {
        const handle = setTimeout(() => setQuery(input.trim()), 300);
        return () => clearTimeout(handle);
    }, [input]);
    const places = useQuery({
        queryKey: ["account", viewerId, "place-search", query],
        queryFn: ({ signal }) => travelApi.places(query, signal),
        enabled: Boolean(viewerId && query.length >= 2 && query === input.trim()),
        retry: false,
    });
    const visit = useMutation({
        mutationFn: (placeId: string) => travelApi.visitPlace(placeId, rating ? Number(rating) : null),
        onSuccess: ({ destinationId }) => {
            void cache.invalidateQueries({ queryKey: ["account", viewerId] });
            router.push("/destinations/" + destinationId);
        }
    });
    const current = query === input.trim() && query.length >= 2;
    if (!viewerId) return null;
    return <section className="content-panel" aria-labelledby="external-place-title">
        <h2 className="section-title" id="external-place-title">Find somewhere new</h2>
        <label className="field">Search the place catalog
            <input type="search" placeholder="Try Moraine Lake" maxLength={120} value={input} onChange={event => setInput(event.target.value)} />
        </label>
        {current && places.isFetching && <p role="status">Searching places…</p>}
        {current && places.isError && <FailureNotice retry={() => void places.refetch()}>{describeFailure(places.error, "Could not search places.")}</FailureNotice>}
        {current && places.isSuccess && !places.data.items.length && <p>No places matched.</p>}
        {current && Boolean(places.data?.items.length) && <>
            <label className="field">Optional rating
                <select value={rating} onChange={event => setRating(event.target.value)}>
                    <option value="">No rating</option>
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
            <ul className="comment-list">
                {places.data?.items.map(place => <li className="comment-line place-result" key={place.placeId}>
                    <div className="comment-copy"><strong>{place.name}</strong><p>{place.subtitle}</p><small>{place.attribution}</small></div>
                    <button className="button button-secondary" type="button" disabled={visit.isPending} onClick={() => visit.mutate(place.placeId)}>
                        {visit.isPending && visit.variables === place.placeId ? "Recording…" : "Mark visited"}
                    </button>
                </li>)}
            </ul>
        </>}
        {visit.isError && <FailureNotice>{describeFailure(visit.error, "Could not record this visit.")}</FailureNotice>}
    </section>;
}
