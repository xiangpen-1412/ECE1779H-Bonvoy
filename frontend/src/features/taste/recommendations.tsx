"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUpRight, MapPin } from "lucide-react";
import { useAuth } from "@/component/auth/auth-provider";
import { destinationCoverPath, describeFailure } from "@/features/travel/travel-api";
import { DestinationPhotoCredit, useDestinationPhoto } from "@/features/travel/destination-photo";
import { PlaceName } from "@/features/travel/place-name";
import { CardsLoading, FailureNotice, Picture, useViewerId } from "@/features/travel/travel-ui";
import { MatchBadge } from "./match-badge";
import { RestaurantCard, TasteSignIn } from "./restaurant-discovery";
import { tasteApi, tasteKey, type TasteItem } from "./taste-api";
import styles from "./taste.module.css";

function DestinationRecommendation({ item }: { item: TasteItem }) {
    const { online, src, commons } = useDestinationPhoto(item.id, destinationCoverPath(item.slug ?? ""));
    return <article className={styles.destinationRecommendation}>
        <Link className={styles.destinationRecLink} href={"/destinations/" + encodeURIComponent(item.id)}>
            <Picture src={src} alt="" commons={commons} />
            <div className={styles.destinationRecCopy}>
                {item.country && <p className="eyebrow">{item.country}</p>}
                <h3><PlaceName place={item} />
                    <ArrowUpRight size={17} className={styles.cardArrow} aria-hidden="true" />
                </h3>
                <MatchBadge item={item} showUnrated />
                {item.match.reasons[0] && <p className={styles.cardReason}>{item.match.reasons[0]}</p>}
            </div>
        </Link>
        <DestinationPhotoCredit photo={online} />
    </article>;
}

export function Recommendations() {
    const viewerId = useViewerId();
    const { status } = useAuth();
    const [locationInput, setLocationInput] = useState("");
    const [location, setLocation] = useState("");
    const picks = useQuery({
        queryKey: [...tasteKey(viewerId), "recommendations", location],
        queryFn: ({ signal }) => tasteApi.recommendations(location, signal),
        enabled: Boolean(viewerId),
        placeholderData: (data, previousQuery) => previousQuery?.queryKey[1] === viewerId ? data : undefined,
    });

    function chooseLocation(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setLocation(locationInput.trim());
    }

    return <>
        <header className={styles.recommendationHero}>
            <div>
                <h1 className="editorial-title">Your recommendations</h1>
                <p className="lede">Discover destinations and restaurants that fit your taste. Rate places you’ve been to sharpen your matches.</p>
                {viewerId && <nav className={styles.jumpLinks} aria-label="Recommendations sections">
                    <a className="text-link" href="#destination-picks">Destinations <ArrowDown size={15} aria-hidden="true" /></a>
                    <a className="text-link" href="#restaurant-picks">Restaurants <ArrowDown size={15} aria-hidden="true" /></a>
                </nav>}
            </div>
            <div className={styles.recommendationHeroImage}>
                <Image src="/images/destinations/dolomites.webp" alt="" fill priority sizes="(max-width: 700px) 100vw, 540px" />
            </div>
        </header>
        {status === "loading" ? <CardsLoading label="Checking your session" /> : viewerId ? <div className={styles.recommendations}>
            {picks.isError && <FailureNotice retry={() => void picks.refetch()}>{describeFailure(picks.error, "Your recommendations couldn’t be loaded.")}</FailureNotice>}
            <section className={styles.recommendationSection} aria-labelledby="destination-picks">
                <div className={styles.sectionHeading}>
                    <h2 id="destination-picks" className="section-title">Destinations</h2>
                    <Link className="text-link" href="/explore">Explore destinations</Link>
                </div>
                {picks.isPending && <CardsLoading label="Loading destination recommendations" />}
                {picks.data && (picks.data.destinations.length ?
                    <div className="destination-grid">{picks.data.destinations.map(item => <DestinationRecommendation key={item.id} item={item} />)}</div> :
                    <div className="empty-panel"><p>You’re caught up on the destinations in the guide.</p></div>)}
            </section>
            <section className={styles.recommendationSection} aria-labelledby="restaurant-picks">
                <div className={styles.sectionHeading}>
                    <h2 id="restaurant-picks" className="section-title">Restaurants</h2>
                    <Link className="text-link" href="/restaurants">Explore restaurants</Link>
                </div>
                <form className={styles.locationForm} onSubmit={chooseLocation}>
                    <label className="field">Find recommendations in a city
                        <input type="search" value={locationInput} onChange={event => setLocationInput(event.target.value)} maxLength={120} placeholder="Try Toronto" />
                    </label>
                    <button className="button button-secondary" type="submit"><MapPin size={16} aria-hidden="true" /> Find picks</button>
                    {location && <button className={styles.removeRating} type="button" onClick={() => {
                        setLocation("");
                        setLocationInput("");
                    }}>Clear city</button>}
                </form>
                {(picks.isPending || picks.isPlaceholderData) && <CardsLoading label="Loading restaurant recommendations" />}
                {!picks.isPlaceholderData && picks.data && <>
                    {picks.data.restaurantLocation && <p className={styles.inlineStatus}>Showing picks in {picks.data.restaurantLocation}.</p>}
                    {picks.data.restaurantProviderUnavailable && <p className={styles.inlineStatus} role="status">Live restaurant search is temporarily unavailable. Saved catalog picks are shown when available.</p>}
                    {picks.data.restaurants.length ?
                        <div className={styles.restaurantGrid}>{picks.data.restaurants.map(item => <RestaurantCard key={item.id} item={item} showReason />)}</div> :
                        <div className="empty-panel"><p>{location ? "No new restaurants were found for this city." : "Enter a city to find restaurants to try."}</p></div>}
                </>}
            </section>
        </div> : <TasteSignIn path="/recommendations" />}
    </>;
}
