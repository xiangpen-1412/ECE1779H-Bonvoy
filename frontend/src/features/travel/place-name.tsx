export function PlaceName({ name, locality }: { name: string; locality?: string | null }) {
    return <span className="place-name">
        {name}{locality && <span className="place-locality">{" ·\u00a0"}{locality}</span>}
    </span>;
}
