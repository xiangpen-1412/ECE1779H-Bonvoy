"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { travelApi, describeFailure, type PlaceSuggestion } from "./travel-api";
import { FailureNotice, Picture, useViewerId } from "./travel-ui";
import { DestinationPhotoCredit, useMapPlacePhoto, useVisiblePlacePhoto } from "./destination-photo";
import { PlaceName } from "./place-name";
import { groupMapSuggestions, mapPlaceLocality } from "./map-place-suggestions";

function MapPlaceDetails({ place }: { place: PlaceSuggestion }) {
    const { ref, visible } = useVisiblePlacePhoto<HTMLDivElement>();
    const { commons, online } = useMapPlacePhoto(visible ? place.placeId : undefined);
    return <>
        <div ref={ref} className="map-place-cover">
            <Picture className="map-place-picture" src={null} alt={"Scenery near " + place.name} commons={commons} sizes="112px" />
        </div>
        <div className="comment-copy">
            <strong><PlaceName name={place.name} locality={mapPlaceLocality(place)} /></strong>
            <small>{place.attribution}</small>
            <DestinationPhotoCredit photo={online} />
        </div>
    </>;
}

export function PlaceExplorer({ query, interestFiltered, suggestion }: {
    query: string;
    interestFiltered: boolean;
    suggestion?: { query: string; href: string };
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
    const { primary, alternatives, alternativesLabel } = groupMapSuggestions(current, places.data?.items ?? []);

    function renderSuggestions(items: PlaceSuggestion[], label: string) {
        return <ul className="comment-list" aria-label={label}>
            {items.map(place => <li className="comment-line place-result" key={place.placeId}>
                <MapPlaceDetails place={place} />
                <button className="button button-secondary" type="button" disabled={visit.isPending} onClick={() => visit.mutate(place.placeId)}>
                    {visit.isPending && visit.variables === place.placeId ? "Recording…" : "Mark visited"}
                </button>
            </li>)}
        </ul>;
    }
    if (!viewerId || !current) return null;
    return <section className="content-panel detail-section" aria-labelledby="external-place-title">
        <h2 className="section-title" id="external-place-title">Map places</h2>
        <p>More places to discover and mark as visited.</p>
        {current && places.isFetching && <p role="status">Searching places…</p>}
        {current && places.isError && <FailureNotice retry={() => void places.refetch()}>{describeFailure(places.error, "Could not search places.")}</FailureNotice>}
        {places.isSuccess && !primary.length && <p>No places matched.</p>}
        {places.isSuccess && primary.length > 0 && <>
            {interestFiltered && <p>The selected interest is unverified for these map suggestions.</p>}
            <label className="field">Optional rating
                <select value={rating} onChange={event => setRating(event.target.value)}>
                    <option value="">No rating</option>
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
            {renderSuggestions(primary, "Map suggestions")}
            {alternatives.length > 0 && alternativesLabel && <details className="place-alternatives">
                <summary>{alternativesLabel}</summary>
                {renderSuggestions(alternatives, alternativesLabel)}
            </details>}
        </>}
        {suggestion && <p><Link className="text-link" href={suggestion.href}>Search for {suggestion.query}</Link></p>}
        {visit.isError && <FailureNotice>{describeFailure(visit.error, "Could not record this visit.")}</FailureNotice>}
    </section>;
}
