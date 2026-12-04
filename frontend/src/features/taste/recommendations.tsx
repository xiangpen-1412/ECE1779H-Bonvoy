"use client";

import Image from "next/image";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { useAuth } from "@/component/auth/auth-provider";
import { destinationCoverPath, describeFailure } from "@/features/travel/travel-api";
import { DestinationPhotoCredit, useDestinationCover, useVisiblePlacePhoto } from "@/features/travel/destination-photo";
import { PlaceCountry, PlaceName } from "@/features/travel/place-name";
import { CardsLoading, FailureNotice, Picture, useViewerId } from "@/features/travel/travel-ui";
import { MatchBadge } from "./match-badge";
import { TasteSignIn } from "./restaurant-discovery";
import { tasteApi, tasteKey, type TasteItem } from "./taste-api";
import styles from "./taste.module.css";

function DestinationRecommendation({ item }: { item: TasteItem }) {
    const { ref, visible } = useVisiblePlacePhoto<HTMLElement>();
    const { online, src, commons, onError } = useDestinationCover(visible ? item.id : undefined, destinationCoverPath(item.slug ?? ""));
    return <article ref={ref} className={styles.destinationRecommendation}>
        <Link className={styles.destinationRecLink} href={"/destinations/" + encodeURIComponent(item.id)}>
            <Picture src={src} alt="" commons={commons} onError={onError} />
            <div className={styles.destinationRecCopy}>
                <PlaceCountry place={item} />
                <h3><PlaceName place={item} includeCountry={false} />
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
    const picks = useQuery({
        queryKey: [...tasteKey(viewerId), "recommendations", "destination"],
        queryFn: ({ signal }) => tasteApi.destinationRecommendations(signal),
        enabled: Boolean(viewerId),
    });

    return <>
        <header className={styles.recommendationHero}>
            <div>
                <h1 className="editorial-title">Your recommendations</h1>
                <p className="lede">Discover destinations that fit your taste. Rate places you’ve been to sharpen your matches.</p>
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
        </div> : <TasteSignIn path="/recommendations" />}
    </>;
}
