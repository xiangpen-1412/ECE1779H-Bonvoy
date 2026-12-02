"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { travelApi, describeFailure } from "./travel-api";
import { FailureNotice, useViewerId } from "./travel-ui";
import { placeLocality } from "./place-locality";
import { PlaceName } from "./place-name";

export function PlaceExplorer({ query, interestFiltered }: {
    query: string;
    interestFiltered: boolean;
}) {
    const [rating, setRating] = useState("");
    const viewerId = useViewerId();
    const router = useRouter();
    const cache = useQueryClient();
    const current = query.length >= 2 && /[\p{L}\p{N}]/u.test(query) ? query : "";
    const places = useQuery({
        queryKey: ["account", viewerId, "place-search", current],
        queryFn: ({ signal }) => travelApi.places(current, signal),
        enabled: Boolean(viewerId && current),
        retry: false,
        staleTime: 60_000,
        refetchOnWindowFocus: false,
    });
    const visit = useMutation({
        mutationFn: (placeId: string) => travelApi.visitPlace(placeId, rating ? Number(rating) : null),
        onSuccess: ({ destinationId }) => {
            void cache.invalidateQueries({ queryKey: ["account", viewerId] });
            router.push("/destinations/" + destinationId);
        }
    });
    const suggestions = places.isSuccess ? places.data.items.filter((place, index, items) =>
        items.findIndex(item => item.placeId === place.placeId) === index) : [];
    if (!viewerId || !current) return null;
    return <section className="content-panel detail-section" aria-labelledby="external-place-title">
        <h2 className="section-title" id="external-place-title">Map places</h2>
        <p>More places to discover and mark as visited.</p>
        {current && places.isFetching && <p role="status">Searching places…</p>}
        {current && places.isError && <FailureNotice retry={() => void places.refetch()}>{describeFailure(places.error, "Could not search places.")}</FailureNotice>}
        {current && places.isSuccess && !suggestions.length && <p>No places matched.</p>}
        {current && suggestions.length > 0 && <>
            {interestFiltered && <p>The selected interest is unverified for these map suggestions.</p>}
            <label className="field">Optional rating
                <select value={rating} onChange={event => setRating(event.target.value)}>
                    <option value="">No rating</option>
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
            <ul className="comment-list" aria-label="Map suggestions">
                {suggestions.map(place => <li className="comment-line place-result" key={place.placeId}>
                    <div className="comment-copy"><strong><PlaceName name={place.name} locality={placeLocality(place)} /></strong><small>{place.attribution}</small></div>
                    <button className="button button-secondary" type="button" disabled={visit.isPending} onClick={() => visit.mutate(place.placeId)}>
                        {visit.isPending && visit.variables === place.placeId ? "Recording…" : "Mark visited"}
                    </button>
                </li>)}
            </ul>
        </>}
        {visit.isError && <FailureNotice>{describeFailure(visit.error, "Could not record this visit.")}</FailureNotice>}
    </section>;
}
