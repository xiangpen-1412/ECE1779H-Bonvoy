"use client";

import Link from "next/link";
import { MessageCircle, UserRoundCheck, UserRoundPlus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { composeMessagePath } from "@/features/messages/message-paths";
import { describeFailure, type Person } from "@/features/travel/travel-api";
import { PersonAvatar } from "@/features/travel/travel-ui";
import { circleApi, circleKeys, type FriendAction, type FriendState } from "./circle-api";
import styles from "./circles.module.css";

export function circleName(person: Person) {
    return [person.firstName, person.lastName].filter(Boolean).join(" ") || "Traveler";
}

export function CirclePersonLink({ person }: { person: Person }) {
    return <Link className={styles.personLink} href={"/authors/" + person.id}>
        <PersonAvatar person={person} />
        <span>{circleName(person)}</span>
    </Link>;
}

export function FriendStatusBadge() {
    return <span className={styles.friendStatus} role="img" aria-label="Friends" tabIndex={0}>
        <UserRoundCheck size={15} aria-hidden="true" />
        <span aria-hidden="true" className={styles.friendTooltip}>Friends</span>
    </span>;
}

export function FriendControls({ viewerId, person, state, allowRemove = false, prominent = false, messagingAvailable = false }: {
    viewerId: string;
    person: Person;
    state: FriendState;
    allowRemove?: boolean;
    prominent?: boolean;
    messagingAvailable?: boolean;
}) {
    const client = useQueryClient();
    const name = circleName(person);
    const statusKey = circleKeys.status(viewerId, person.id);
    const change = useMutation({
        mutationFn: (action: FriendAction) => circleApi.changeFriendship(person.id, action),
        onSuccess: ({ state }) => {
            client.setQueryData(statusKey, { userId: person.id, state });
        },
        onSettled: async () => {
            await Promise.all([
                client.invalidateQueries({ queryKey: circleKeys.friends(viewerId) }),
                client.invalidateQueries({ queryKey: circleKeys.people(viewerId) }),
                client.invalidateQueries({ queryKey: statusKey }),
                client.invalidateQueries({ queryKey: ["account", viewerId, "posts"] }),
            ]);
        },
    });

    if (state === "accepted" && !allowRemove && !messagingAvailable) return null;

    return <div className={styles.friendControls}>
        {state === "none" && <button className={prominent ? "button button-primary" : "button button-secondary"} type="button"
            aria-label={"Add friend " + name} disabled={change.isPending} onClick={() => change.mutate("send")}>
            <UserRoundPlus size={16} aria-hidden="true" /> Add friend
        </button>}
        {state === "incoming" && <>
            <button className="button button-primary" type="button" aria-label={"Accept friend request from " + name}
                disabled={change.isPending} onClick={() => change.mutate("accept")}>Accept</button>
            <button className="button button-secondary" type="button" aria-label={"Decline friend request from " + name}
                disabled={change.isPending} onClick={() => change.mutate("dismiss")}>Decline</button>
        </>}
        {state === "outgoing" && <>
            <span className={styles.muted}>Request sent</span>
            <button className="button button-secondary" type="button" aria-label={"Cancel friend request to " + name}
                disabled={change.isPending} onClick={() => change.mutate("dismiss")}>Cancel</button>
        </>}
        {state === "accepted" && messagingAvailable && <Link className="button button-secondary"
            href={composeMessagePath(person.id)} aria-label={"Message " + name}>
            <MessageCircle size={16} aria-hidden="true" /> Message
        </Link>}
        {state === "accepted" && allowRemove && <button className="button button-secondary" type="button"
            aria-label={"Remove friend " + name} disabled={change.isPending}
            onClick={() => change.mutate("remove")}>Remove friend</button>}
        {change.isError && <p className="field-error" role="alert">{describeFailure(change.error, "Could not update this friendship.")}</p>}
    </div>;
}

export function FriendProfileAction({ viewerId, person }: { viewerId: string; person: Person }) {
    const relationship = useQuery({
        queryKey: circleKeys.status(viewerId, person.id),
        queryFn: ({ signal }) => circleApi.status(person.id, signal),
    });
    if (relationship.isPending) return <span className={styles.muted} role="status">Checking friendship…</span>;
    if (relationship.isError) return <button className="button button-secondary" type="button"
        onClick={() => void relationship.refetch()}>Retry friendship status</button>;
    return <>
        {relationship.data.state === "accepted" && <FriendStatusBadge />}
        <FriendControls viewerId={viewerId} person={person} state={relationship.data.state} prominent allowRemove />
    </>;
}
