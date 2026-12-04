import { placeCountry, placeLocality, type PlaceLocation } from "./place-locality";

export function PlaceName(props: ({ place: PlaceLocation } | { name: string; locality?: string | null }) & { includeCountry?: boolean }) {
    const name = "place" in props ? props.place.name : props.name;
    const locality = "place" in props ? placeLocality(props.place, { includeCountry: props.includeCountry }) : props.locality;
    return <span className="place-name">
        {name}{locality && <span className="place-locality">{" ·\u00a0"}{locality}</span>}
    </span>;
}

export function PlaceCountry({ place }: { place: PlaceLocation }) {
    const country = placeCountry(place);
    return country ? <p className="eyebrow">{country}</p> : null;
}
