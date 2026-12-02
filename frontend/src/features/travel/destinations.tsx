"use client";

import type { FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/component/auth/auth-provider";
import { authHref } from "@/features/auth/redirect";
import { PlaceExplorer } from "./place-explorer";
import { VisitControl } from "./social-actions";
import { DestinationTaste } from "@/features/taste/taste-panel";
import { useDestinationMatches } from "@/features/taste/taste-queries";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { isApiError } from "@/lib/api/api-erros";
import { travelApi } from "./travel-api";
import { DestinationPhotoCredit, useDestinationPhoto } from "./destination-photo";
import { PlaceName } from "./place-name";
import { CardsLoading, DestinationCard, FailureNotice, MoreButton, Picture, PostFeed, useViewerId } from "./travel-ui";

const featured = ["banff", "kyoto", "dolomites"];

export function FeaturedDestinations() {
    const viewerId = useViewerId();
    const result = useQuery({
        queryKey: ["account", viewerId, "destinations", "featured"],
        enabled: Boolean(viewerId),
        queryFn: ({ signal }) => travelApi.destinations({ limit: 20 }, signal),
    });

    const list = result.data?.items ?? [];
    const matches = useDestinationMatches(viewerId, list.map(place => place.id));
    const score = (place: (typeof list)[number]) => matches.get(place.id)?.match.score ?? 0;
    const ranked = list.filter(place => score(place) >= 60).sort((first, second) => score(second) - score(first));
    const fallback = featured.map(slug => list.find(place => place.slug === slug)).filter(place => place !== undefined);
    const personalized = ranked.length > 0;
    const cards = personalized ? ranked.slice(0, 3) : fallback.length ? fallback : list.slice(0, 3);

    if (!viewerId) return null;
    return <section className="shell page-section" aria-labelledby="destination-title">
        <div className="section-heading">
            <div><h2 className="section-title" id="destination-title">{personalized ? "Recommended for you" : "Places to go"}</h2></div>
            <Link href={personalized ? "/recommendations" : "/explore"} className="text-link">{personalized ? "See all recommendations" : "All destinations"}</Link>
        </div>
        {result.isPending && <CardsLoading label="Loading destinations" />}
        {result.isError && <FailureNotice retry={() => void result.refetch()}>Destinations couldn’t be loaded.</FailureNotice>}
        {result.isSuccess && (cards.length ?
            <div className="destination-grid featured-grid">{cards.map(place => <DestinationCard key={place.id} destination={place} taste={matches.get(place.id)} discoverPhoto />)}</div> :
            <div className="empty-panel"><p>There are no destinations in the guide yet.</p></div>)}
    </section>;
}

const tags = ["city", "coast", "culture", "food", "hiking", "mountains", "nature"];
const tagLabel = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);
type StoryFilters = { postQ?: string; postTag?: string };

function exploreHref(q: string, tag: string, { postQ, postTag }: StoryFilters = {}) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (tag) query.set("tag", tag);
    if (postQ !== undefined) query.set("postQ", postQ);
    if (postTag) query.set("postTag", postTag);
    return query.size ? "/explore?" + query : "/explore";
}

function DestinationFilters({ q, tag, storyFilters }: { q: string; tag: string; storyFilters: StoryFilters }) {
    const router = useRouter();
    const options = tag && !tags.includes(tag) ? [...tags, tag] : tags;

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        router.push(exploreHref(String(data.get("q") ?? "").trim(), tag, storyFilters));
    }

    return <>
        <form className="filters" role="search" aria-label="Find destinations" onSubmit={search}>
            <label className="field">Search destinations
                <input type="search" name="q" maxLength={100} defaultValue={q} placeholder="Try Banff or Japan" />
            </label>
            <button className="button button-primary" type="submit"><Search size={17} aria-hidden="true" /> Search</button>
        </form>
        <nav className="chips filter-chips" aria-label="Filter by interest">
            {[["", "All interests"], ...options.map(option => [option, tagLabel(option)])].map(([option, label]) => (
                <Link key={option} className="chip" href={exploreHref(q, option, storyFilters)} aria-current={tag === option ? "true" : undefined} scroll={false}>{label}</Link>
            ))}
        </nav>
    </>;
}

export function Explorer() {
    const params = useSearchParams();
    const viewerId = useViewerId();
    const { status } = useAuth();
    const postTag = params.get("postTag")?.slice(0, 100).trim();
    const postQ = params.get("postQ")?.slice(0, 100).trim();
    const storyFilters = { postQ, postTag };
    const showStories = postQ !== undefined || Boolean(postTag);
    const q = (params.get("q") ?? "").slice(0, 100).trim();
    const tag = (params.get("tag") ?? "").trim().toLowerCase().slice(0, 40);
    const showDestinations = !showStories || Boolean(q || tag);
    const result = useInfiniteQuery({
        queryKey: ["account", viewerId, "destinations", q, tag],
        enabled: Boolean(viewerId && showDestinations),
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => travelApi.destinations({ q, tag, cursor: pageParam }, signal),
        getNextPageParam: page => page.nextCursor ?? undefined,
    });
    const list = result.data?.pages.flatMap(page => page.items) ?? [];
    const matches = useDestinationMatches(viewerId, list.map(place => place.id));
    const mapFallback = result.isSuccess && !result.isFetching && !result.hasNextPage &&
        list.length === 0 && q.length >= 2 && /[\p{L}\p{N}]/u.test(q);
    const clearFiltersHref = exploreHref("", "", storyFilters);

    if (!viewerId) return status === "loading" ? <CardsLoading label="Checking your session" /> :
        <Link className="text-link" href={authHref("/login", exploreHref(q, tag, storyFilters))}>Sign in to explore</Link>;

    return <>
        {showDestinations && <>
            <DestinationFilters key={q + ":" + tag} q={q} tag={tag} storyFilters={storyFilters} />
            <PlaceExplorer catalogQuery={q} fallback={mapFallback ? { clearFiltersHref, interestFiltered: Boolean(tag) } : undefined} />
        </>}
        <form key={postQ} className="filters" role="search" aria-label="Find travel stories" action="/explore">
            {q && <input type="hidden" name="q" value={q} />}
            {tag && <input type="hidden" name="tag" value={tag} />}
            {postTag && <input type="hidden" name="postTag" value={postTag} />}
            <label className="field">Search travel stories
                <input type="search" name="postQ" maxLength={100} defaultValue={postQ} placeholder="Search story titles and text" />
            </label>
            <button className="button button-primary" type="submit"><Search size={17} aria-hidden="true" /> Search stories</button>
        </form>
        {showDestinations && <section aria-label="Destination results">
            {result.isPending && <CardsLoading label="Searching destinations" />}
            {result.isError && !result.data && <FailureNotice retry={() => void result.refetch()}>Destinations couldn’t be loaded.</FailureNotice>}
            {result.isSuccess && list.length === 0 && !mapFallback && <div className="empty-panel"><p>No destinations match your search.</p><Link href={clearFiltersHref} className="text-link">Clear filters</Link></div>}
            <div className="destination-grid">{list.map(place => <DestinationCard key={place.id} destination={place} taste={matches.get(place.id)} />)}</div>
            {result.isFetchNextPageError && <FailureNotice>Could not load more destinations.</FailureNotice>}
            {result.hasNextPage && <MoreButton busy={result.isFetchingNextPage} action={() => void result.fetchNextPage()} />}
        </section>}
        {showStories && <section className="detail-section" aria-labelledby="explore-stories-title">
            <div className="section-heading">
                <h2 className="section-title" id="explore-stories-title">{postTag ? "Stories tagged #" + postTag : "Travel stories"}</h2>
                <Link href={exploreHref(q, tag)} className="text-link">Clear story search</Link>
            </div>
            <PostFeed q={postQ} tag={postTag} />
        </section>}
    </>;
}

export function DestinationDetail({ slug: id }: { slug: string }) {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const result = useQuery({
        queryKey: ["account", viewerId, "destination", id],
        enabled: Boolean(viewerId),
        queryFn: ({ signal }) => travelApi.destination(id, signal),
    });
    const photo = useDestinationPhoto(result.data?.id, result.data?.coverImagePath ?? null);

    if (!viewerId && status !== "loading") return <Link className="text-link" href={"/login?redirect=" + encodeURIComponent("/destinations/" + id)}>Sign in to see this destination</Link>;
    if (result.isPending) return <CardsLoading count={1} label="Loading destination" />;
    if (result.isError) return isApiError(result.error) && result.error.status === 404 ?
        <div className="empty-panel"><p>That destination isn’t in the guide.</p><Link href="/explore" className="text-link">Explore destinations</Link></div> :
        <FailureNotice retry={() => void result.refetch()}>Could not load this destination.</FailureNotice>;

    const destination = result.data;
    return <>
        <header className="page-heading">
            <Link href="/explore" className="text-link">Explore destinations</Link>
            <p className="eyebrow">{destination.country}</p>
            <h1 className="editorial-title"><PlaceName place={destination} /></h1>
        </header>
        <Picture src={photo.src} alt={destination.name} sizes="(max-width: 660px) 100vw, 920px" commons={photo.commons} />
        <DestinationPhotoCredit photo={photo.online} />
        {destination.subtitle && <p className="lede">{destination.subtitle}</p>}
        {destination.attribution && <small>{destination.attribution}</small>}
        <p className="lede detail-caption">{destination.summary}</p>
        {Boolean(destination.ratingCount) && <p>Average rating: {destination.averageRating?.toFixed(1)} · {destination.ratingCount} ratings</p>}
        {viewerId && <DestinationTaste key={destination.id} viewerId={viewerId} id={destination.id} />}
        <VisitControl destinationId={destination.id} />
        <div className="chips" style={{ marginTop: "1rem" }}>
            {destination.tags.map(tag => <Link key={tag} className="chip" href={exploreHref("", tag.toLowerCase())}>{tagLabel(tag)}</Link>)}
        </div>
        <section className="detail-section" aria-labelledby="related-title">
            <div className="section-heading">
                <h2 className="section-title" id="related-title">Stories from <PlaceName place={destination} /></h2>
                <Link href={"/posts/new?destination=" + encodeURIComponent(destination.id)} className="text-link">Write a post</Link>
            </div>
            <PostFeed destinationId={destination.id} />
        </section>
    </>;
}
