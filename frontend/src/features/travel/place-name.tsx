import { placeLocality, type PlaceLocation } from "./place-locality";

export function PlaceName(props: { place: PlaceLocation } | { name: string; locality?: string | null }) {
    const name = "place" in props ? props.place.name : props.name;
    const locality = "place" in props ? placeLocality(props.place) : props.locality;
    return <span className="place-name">
        {name}{locality && <span className="place-locality">{" ·\u00a0"}{locality}</span>}
    </span>;
}
