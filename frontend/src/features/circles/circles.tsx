"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Search, UsersRound } from "lucide-react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { usePrivateMessagingAvailable } from "@/features/messages/messaging-availability";
import { ProfileNavigation } from "@/features/profile/profile-navigation";
import type { Person } from "@/features/travel/travel-api";
import { FailureNotice, MoreButton, useViewerId } from "@/features/travel/travel-ui";
import { circleApi, circleKeys, type FriendState } from "./circle-api";
import { CirclePersonLink, FriendControls, FriendStatusBadge } from "./friend-actions";
import { TravelGroups } from "./travel-groups";
import styles from "./circles.module.css";

function FriendRow({ person, state, viewerId, allowRemove = false, messagingAvailable = false }: {
    person: Person;
    state: FriendState;
    viewerId: string;
    allowRemove?: boolean;
    messagingAvailable?: boolean;
}) {
    return <li className={styles.personRow}>
        <div className={styles.personIdentity}>
            <CirclePersonLink person={person} />
            {state === "accepted" && <FriendStatusBadge />}
        </div>
        <FriendControls person={person} state={state} viewerId={viewerId} allowRemove={allowRemove}
            messagingAvailable={messagingAvailable} />
    </li>;
}

function TravelerSearch({ viewerId, messagingAvailable }: { viewerId: string; messagingAvailable: boolean }) {
    const [input, setInput] = useState("");
    const [query, setQuery] = useState("");
    const travelers = useInfiniteQuery({
        queryKey: [...circleKeys.people(viewerId), query],
        initialPageParam: 1,
        queryFn: ({ pageParam, signal }) => circleApi.people(query, pageParam, signal),
        getNextPageParam: page => page.nextPage ?? undefined,
    });

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const nextQuery = input.trim();
        if (nextQuery === query) void travelers.refetch();
        else setQuery(nextQuery);
    }

    const people = travelers.data?.pages.flatMap(page => page.items) ?? [];
    return <section className={styles.panel + " " + styles.finder} id="find-friends" tabIndex={-1} aria-labelledby="circle-find-title">
        <h2 className={styles.sectionTitle} id="circle-find-title">Find friends</h2>
        <form className={styles.inlineForm} onSubmit={search}>
            <label className="field"><span className="sr-only">Traveler name</span>
                <input type="search" placeholder="Search by name" value={input} maxLength={100}
                    onChange={event => setInput(event.target.value)} />
            </label>
            <button className="button button-secondary" type="submit"><Search size={16} aria-hidden="true" /> Search</button>
        </form>
        {travelers.isPending && <p className={styles.muted} role="status">Looking for travelers…</p>}
        {travelers.isError && !travelers.data && <FailureNotice retry={() => void travelers.refetch()}>Could not find travelers.</FailureNotice>}
        {travelers.isSuccess && !people.length && <p className={styles.muted}>{query ? "No travelers match that name." : "No travelers are available yet."}</p>}
        {people.length > 0 && <ul className={styles.personList}>{people.map(person =>
            <FriendRow key={person.id} person={person} state={person.state} viewerId={viewerId}
                messagingAvailable={messagingAvailable} />
        )}</ul>}
        {travelers.isFetchNextPageError && <FailureNotice>Could not load more travelers.</FailureNotice>}
        {travelers.hasNextPage && <MoreButton busy={travelers.isFetchingNextPage} action={() => void travelers.fetchNextPage()} />}
    </section>;
}

function CirclesContent({ viewerId }: { viewerId: string }) {
    const messagingAvailable = usePrivateMessagingAvailable();
    const friends = useQuery({
        queryKey: circleKeys.friends(viewerId),
        queryFn: ({ signal }) => circleApi.friends(signal),
    });
    const accepted = friends.data?.accepted ?? [];
    const incoming = friends.data?.incoming ?? [];
    const outgoing = friends.data?.outgoing ?? [];

    useEffect(() => {
        function focusSection() {
            const hash = window.location.hash;
            if (hash !== "#find-friends" && hash !== "#friends") return;
            const section = document.getElementById(hash.slice(1));
            section?.focus({ preventScroll: true });
            section?.scrollIntoView();
        }

        focusSection();
        window.addEventListener("hashchange", focusSection);
        return () => window.removeEventListener("hashchange", focusSection);
    }, []);

    return <div className={"shell page-section " + styles.page}>
        <ProfileNavigation active="friends" />
        <header className={"page-heading " + styles.pageHeading}>
            <h1 className="editorial-title">Friends</h1>
            <p className="lede">Find travelers, manage friend requests, and plan group trips.</p>
            <div className="inline-actions">
                <a className="button button-primary" href="#find-friends">Find friends</a>
            </div>
        </header>
        <div className={styles.grid}>
            <section className={styles.panel} id="friends" tabIndex={-1} aria-labelledby="circle-friends-title">
                <div className={styles.panelHeading}>
                    <div className={styles.panelIcon}><UsersRound size={19} aria-hidden="true" /></div>
                    <h2 className={styles.sectionTitle} id="circle-friends-title">Friends</h2>
                </div>
                {friends.isPending && <p className={styles.muted} role="status">Loading friends…</p>}
                {friends.isError && !friends.data && <FailureNotice retry={() => void friends.refetch()}>Could not load your friends.</FailureNotice>}
                {incoming.length > 0 && <section className={styles.requestSection} aria-labelledby="circle-incoming-title">
                    <h3 id="circle-incoming-title">Incoming requests</h3>
                    <ul className={styles.personList}>{incoming.map(person =>
                        <FriendRow key={person.id} person={person} state="incoming" viewerId={viewerId} />
                    )}</ul>
                </section>}
                {friends.data && !accepted.length && <p className={styles.muted}>Your accepted friends will appear here.</p>}
                {accepted.length > 0 && <ul className={styles.personList}>{accepted.map(person =>
                    <FriendRow key={person.id} person={person} state="accepted" viewerId={viewerId}
                        allowRemove messagingAvailable={messagingAvailable} />
                )}</ul>}
                {outgoing.length > 0 && <section className={styles.requestSection} aria-labelledby="circle-outgoing-title">
                    <h3 id="circle-outgoing-title">Sent requests</h3>
                    <ul className={styles.personList}>{outgoing.map(person =>
                        <FriendRow key={person.id} person={person} state="outgoing" viewerId={viewerId} />
                    )}</ul>
                </section>}
            </section>
            <TravelGroups viewerId={viewerId} friends={friends.data?.accepted} messagingAvailable={messagingAvailable} />
            <TravelerSearch viewerId={viewerId} messagingAvailable={messagingAvailable} />
        </div>
    </div>;
}

export function Circles() {
    const viewerId = useViewerId();
    return viewerId ? <CirclesContent key={viewerId} viewerId={viewerId} /> : null;
}
