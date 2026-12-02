"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Search, Utensils } from "lucide-react";
import { useAuth } from "@/component/auth/auth-provider";
import { isApiError } from "@/lib/api/api-erros";
import { PlaceName } from "@/features/travel/place-name";
import { describeFailure } from "@/features/travel/travel-api";
import { CardsLoading, FailureNotice, useViewerId } from "@/features/travel/travel-ui";
import { MatchBadge } from "./match-badge";
import { tasteApi, tasteKey, type TasteItem } from "./taste-api";
import { TastePanel } from "./taste-panel";
import { useTasteItem } from "./taste-queries";
import styles from "./taste.module.css";

const restaurantHref = (id: string) => "/restaurants/" + encodeURIComponent(id);

export function RestaurantCard({ item, showReason = false }: { item: TasteItem; showReason?: boolean }) {
    return <Link href={restaurantHref(item.id)} className={styles.restaurantCard}>
        <span className={styles.restaurantIcon}><Utensils size={20} aria-hidden="true" /></span>
        <div className={styles.restaurantCopy}>
            <h3><PlaceName place={item} /></h3>
            {item.subtitle && <p>{item.subtitle}</p>}
            <MatchBadge item={item} showUnrated />
            {showReason && item.match.reasons[0] && <p className={styles.cardReason}>{item.match.reasons[0]}</p>}
            {item.attribution && <small>{item.attribution}</small>}
        </div>
        <ArrowUpRight size={16} className={styles.cardArrow} aria-hidden="true" />
    </Link>;
}

export function RestaurantDiscoveryLink() {
    return <Link href="/restaurants" className={styles.discoveryLink}>
        <span className={styles.restaurantIcon}><Utensils size={20} aria-hidden="true" /></span>
        <span><strong>Explore restaurants</strong><small>Search for a restaurant and see your taste match.</small></span>
        <ArrowUpRight size={18} className={styles.cardArrow} aria-hidden="true" />
    </Link>;
}

export function TasteSignIn({ path }: { path: string }) {
    return <div className="empty-panel"><p>Sign in to see your taste matches and rate places you’ve been.</p>
        <Link className="button button-primary" href={"/login?redirect=" + encodeURIComponent(path)}>Sign in</Link>
    </div>;
}

export function RestaurantExplorer() {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const [filters, setFilters] = useState({ location: "", q: "" });
    const result = useQuery({
        queryKey: [...tasteKey(viewerId), "restaurant-search", filters],
        queryFn: ({ signal }) => tasteApi.restaurants(filters.location, filters.q, signal),
        enabled: Boolean(viewerId),
    });

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setFilters({ location: String(data.get("location") ?? "").trim(), q: String(data.get("q") ?? "").trim() });
    }

    if (status === "loading") return <CardsLoading count={2} label="Checking your session" />;
    if (!viewerId) return <TasteSignIn path="/restaurants" />;
    const searching = Boolean(filters.location || filters.q);
    const title = filters.q ? "Results for “" + filters.q + "”" : filters.location ? "Restaurants in " + filters.location : "Explore the catalog";

    return <div className={styles.explorer}>
        <form className={styles.searchForm} role="search" aria-label="Search restaurants" onSubmit={search}>
            <label className="field">Restaurant
                <input name="q" type="search" maxLength={120} placeholder="Try a restaurant name" />
            </label>
            <label className="field">City
                <input name="location" type="search" maxLength={120} placeholder="Try Toronto" />
            </label>
            <button className="button button-primary" type="submit"><Search size={17} aria-hidden="true" /> Search</button>
        </form>
        {result.isPending && <CardsLoading label="Loading restaurants" />}
        {result.isError && <FailureNotice retry={() => void result.refetch()}>{describeFailure(result.error, "Restaurants couldn’t be loaded.")}</FailureNotice>}
        {result.data && <>
            {result.data.providerUnavailable && <p className={styles.inlineStatus} role="status">Live restaurant search is temporarily unavailable. Saved catalog results are shown when available.</p>}
            {result.data.items.length > 0
                ? <section aria-label={title}>
                    <h2 className={styles.listHeading}>{title}</h2>
                    <div className={styles.restaurantGrid}>{result.data.items.map(item => <RestaurantCard key={item.id} item={item} showReason />)}</div>
                </section>
                : <div className="empty-panel"><p>{searching ? "No restaurants matched this search." : "Search by city or restaurant name to find your first place."}</p></div>}
        </>}
    </div>;
}

export function RestaurantDetail({ id }: { id: string }) {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const result = useTasteItem(viewerId, "restaurant", id);

    if (!viewerId && status !== "loading") return <TasteSignIn path={restaurantHref(id)} />;
    if (result.isPending) return <CardsLoading count={1} label="Loading restaurant" />;
    if (result.isError) return isApiError(result.error) && result.error.status === 404 ?
        <div className="empty-panel"><p>This restaurant couldn’t be found.</p><Link href="/restaurants" className="text-link">Explore restaurants</Link></div> :
        <FailureNotice retry={() => void result.refetch()}>{describeFailure(result.error, "This restaurant couldn’t be loaded.")}</FailureNotice>;
    if (!result.data || !viewerId) return null;
    const item = result.data;

    return <>
        <header className="page-heading">
            <Link className="text-link" href="/restaurants">Explore restaurants</Link>
            <h1 className="editorial-title"><PlaceName place={item} /></h1>
            {item.subtitle && <p className="lede">{item.subtitle}</p>}
            {item.tags.length > 0 && <ul className="chips" aria-label="Restaurant categories">
                {item.tags.map(tag => <li key={tag} className="chip">{tag}</li>)}
            </ul>}
            {item.attribution && <small>{item.attribution}</small>}
        </header>
        <TastePanel viewerId={viewerId} item={item} />
    </>;
}
