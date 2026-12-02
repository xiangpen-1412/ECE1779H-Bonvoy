"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronDown, Map, MessageCircle, Plus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { groupThreadPath } from "@/features/messages/message-paths";
import { describeFailure, type Person } from "@/features/travel/travel-api";
import { FailureNotice } from "@/features/travel/travel-ui";
import { circleApi, circleKeys, type TravelGroup } from "./circle-api";
import { CirclePersonLink, circleName } from "./friend-actions";
import styles from "./circles.module.css";

function CreateGroup({ viewerId, onCreated, onCancel }: {
    viewerId: string;
    onCreated: (id: string) => void;
    onCancel: () => void;
}) {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const client = useQueryClient();
    const key = circleKeys.groups(viewerId);
    const create = useMutation({
        mutationFn: circleApi.createGroup,
        onSuccess: async group => {
            await client.cancelQueries({ queryKey: key });
            client.setQueryData<TravelGroup[]>(key, known => [group, ...(known ?? [])]);
            onCreated(group.id);
            void client.invalidateQueries({ queryKey: key });
        },
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (name.trim() && !create.isPending) create.mutate({ name, description });
    }

    return <form className={styles.createForm} onSubmit={submit}>
        <label className="field">Group name
            <input required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="field">Description <span className="sr-only">(optional)</span>
            <textarea rows={2} maxLength={280} value={description} onChange={event => setDescription(event.target.value)} />
        </label>
        <div className="inline-actions">
            <button className="button button-primary" type="submit" disabled={create.isPending || !name.trim()}>
                {create.isPending ? "Creating…" : "Create group"}
            </button>
            <button className="button button-secondary" type="button" disabled={create.isPending} onClick={onCancel}>Cancel</button>
        </div>
        {create.isError && <p className="field-error" role="alert">{describeFailure(create.error, "Could not create your group.")}</p>}
    </form>;
}

type GroupAction = { kind: "add" | "remove"; userId: string } | { kind: "delete" };

function GroupCard({ group, viewerId, friends, initiallyOpen, messagingAvailable }: {
    group: TravelGroup;
    viewerId: string;
    friends: Person[] | undefined;
    initiallyOpen: boolean;
    messagingAvailable: boolean;
}) {
    const client = useQueryClient();
    const [selected, setSelected] = useState("");
    const [confirm, setConfirm] = useState(false);
    const isOwner = group.owner.id === viewerId;
    const available = friends?.filter(friend => !group.members.some(member => member.id === friend.id)) ?? [];
    const selectedIsAvailable = available.some(friend => friend.id === selected);
    const update = useMutation({
        mutationFn: (action: GroupAction) => {
            if (action.kind === "delete") return circleApi.deleteGroup(group.id);
            if (action.kind === "add") return circleApi.addMember(group.id, action.userId);
            return circleApi.removeMember(group.id, action.userId);
        },
        onSuccess: async (_, action) => {
            if (action.kind === "add") setSelected("");
            setConfirm(false);
            await client.invalidateQueries({ queryKey: circleKeys.groups(viewerId) });
        },
    });

    function addMember(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (selectedIsAvailable && !update.isPending) update.mutate({ kind: "add", userId: selected });
    }

    const memberCount = group.members.length + 1;
    return <li className={styles.groupItem}>
        <details open={initiallyOpen || undefined}>
            <summary className={styles.groupSummary}>
                <div>
                    <strong>{group.name}</strong>
                    <small>{memberCount} {memberCount === 1 ? "member" : "members"}{isOwner && " · Organizer"}</small>
                </div>
                <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <div className={styles.groupContent}>
                {group.description && <p className={styles.groupDescription}>{group.description}</p>}
                {messagingAvailable && <div className="inline-actions">
                    <Link className="button button-secondary" href={groupThreadPath(group.id)} aria-label={"Message " + group.name}>
                        <MessageCircle size={16} aria-hidden="true" /> Message group
                    </Link>
                </div>}
                <ul aria-label={"Members of " + group.name} className={styles.personList}>
                    <li className={styles.personRow}><CirclePersonLink person={group.owner} /><span className={styles.muted}>Organizer</span></li>
                    {group.members.map(member => <li className={styles.personRow} key={member.id}>
                        <CirclePersonLink person={member} />
                        {isOwner && <button type="button" className="button button-secondary"
                            aria-label={"Remove " + circleName(member) + " from " + group.name} disabled={update.isPending}
                            onClick={() => update.mutate({ kind: "remove", userId: member.id })}>Remove</button>}
                    </li>)}
                </ul>
                {isOwner && available.length > 0 && <form className={styles.inlineForm} onSubmit={addMember}>
                    <label className="field"><span className="sr-only">Friend to add to {group.name}</span>
                        <select value={selectedIsAvailable ? selected : ""} onChange={event => setSelected(event.target.value)} required>
                            <option value="">Choose a friend</option>
                            {available.map(friend => <option key={friend.id} value={friend.id}>{circleName(friend)}</option>)}
                        </select>
                    </label>
                    <button className="button button-secondary" type="submit" disabled={!selectedIsAvailable || update.isPending}>Add to group</button>
                </form>}
                {isOwner && friends && !available.length && <p className={styles.muted}>
                    {friends.length ? "All your friends are in this group." : "Accept a friend request or make a friend to add them here."}
                </p>}
                {confirm ? <div className={styles.groupConfirm}>
                    <p>{isOwner ? "Delete this group for everyone?" : "Leave this group?"}</p>
                    <div className="inline-actions">
                        <button type="button" className="button button-danger" disabled={update.isPending}
                            onClick={() => update.mutate(isOwner ? { kind: "delete" } : { kind: "remove", userId: viewerId })}>
                            {isOwner ? "Delete group" : "Leave group"}
                        </button>
                        <button type="button" className="button button-secondary" disabled={update.isPending}
                            onClick={() => setConfirm(false)}>Cancel</button>
                    </div>
                </div> : <button type="button" className={styles.groupManage}
                    onClick={() => { update.reset(); setConfirm(true); }} disabled={update.isPending}>
                    {isOwner ? "Delete group" : "Leave group"}
                </button>}
                {update.isError && <p className="field-error" role="alert">{describeFailure(update.error, "Could not update this group.")}</p>}
            </div>
        </details>
    </li>;
}

export function TravelGroups({ viewerId, friends, messagingAvailable }: {
    viewerId: string;
    friends: Person[] | undefined;
    messagingAvailable: boolean;
}) {
    const [isCreating, setIsCreating] = useState(false);
    const [createdGroup, setCreatedGroup] = useState<string | null>(null);
    const groups = useQuery({
        queryKey: circleKeys.groups(viewerId),
        queryFn: ({ signal }) => circleApi.groups(signal),
    });

    return <section className={styles.panel + " " + styles.groups} aria-labelledby="circle-groups-title">
        <div className={styles.panelHeading}>
            <div className={styles.panelIcon}><Map size={19} aria-hidden="true" /></div>
            <h2 className={styles.sectionTitle} id="circle-groups-title">Groups</h2>
            {!isCreating && <button className={"button button-primary " + styles.newGroup} type="button" onClick={() => setIsCreating(true)}>
                <Plus size={16} aria-hidden="true" /> New group
            </button>}
        </div>
        {isCreating && <CreateGroup viewerId={viewerId} onCancel={() => setIsCreating(false)}
            onCreated={id => { setCreatedGroup(id); setIsCreating(false); }} />}
        {groups.isPending && <p className={styles.muted} role="status">Loading groups…</p>}
        {groups.isError && !groups.data && <FailureNotice retry={() => void groups.refetch()}>Could not load your groups.</FailureNotice>}
        {groups.data && groups.data.length === 0 && !isCreating && <div className={styles.groupEmpty}>
            <p>Create a group for an upcoming trip, then add your friends.</p>
        </div>}
        {groups.data && groups.data.length > 0 && <ul className={styles.groupList}>
            {groups.data.map(group => <GroupCard key={group.id} group={group} viewerId={viewerId}
                friends={friends} initiallyOpen={group.id === createdGroup} messagingAvailable={messagingAvailable} />)}
        </ul>}
    </section>;
}
