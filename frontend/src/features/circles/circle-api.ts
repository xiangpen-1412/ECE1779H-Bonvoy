import type { Person } from "@/features/travel/travel-api";
import { request } from "@/lib/request/request";

export type FriendState = "none" | "incoming" | "outgoing" | "accepted";
export type FriendAction = "send" | "accept" | "dismiss" | "remove";
type FriendStatus = { userId: string; state: FriendState };
export type Friendships = Record<Exclude<FriendState, "none">, Person[]>;
type Traveler = Person & { state: FriendState };

export type TravelGroup = {
    id: string;
    name: string;
    description: string | null;
    owner: Person;
    members: Person[];
};

const endpoint = "/api/circles";
const friendPath = (id: string) => endpoint + "/friends/" + encodeURIComponent(id);
const groupPath = (id: string) => endpoint + "/groups/" + encodeURIComponent(id);
const memberPath = (groupId: string, userId: string) => groupPath(groupId) + "/members/" + encodeURIComponent(userId);

const key = (viewerId: string) => ["account", viewerId, "circles"] as const;
export const circleKeys = {
    friends: (viewerId: string) => [...key(viewerId), "friends"] as const,
    status: (viewerId: string, personId: string) => [...key(viewerId), "status", personId] as const,
    people: (viewerId: string) => [...key(viewerId), "people"] as const,
    groups: (viewerId: string) => [...key(viewerId), "groups"] as const,
};

export const circleApi = {
    people: (q: string, page: number, signal: AbortSignal) => {
        const params = new URLSearchParams({ q, page: String(page) });
        return request<{ items: Traveler[]; nextPage: number | null }>(endpoint + "/people?" + params, { signal });
    },
    friends: (signal: AbortSignal) => request<Friendships>(endpoint + "/friends", { signal }),
    status: (id: string, signal: AbortSignal) => request<FriendStatus>(friendPath(id), { signal }),
    changeFriendship: (id: string, action: FriendAction) => {
        const path = { send: "/request", accept: "/accept", dismiss: "/request", remove: "" }[action];
        return request<FriendStatus>(friendPath(id) + path, {
            method: action === "dismiss" || action === "remove" ? "DELETE" : "PUT",
        });
    },
    groups: (signal: AbortSignal) => request<TravelGroup[]>(endpoint + "/groups", { signal }),
    createGroup: (body: { name: string; description: string }) => request<TravelGroup>(endpoint + "/groups", { method: "POST", body }),
    deleteGroup: (id: string) => request(groupPath(id), { method: "DELETE" }),
    addMember: (id: string, userId: string) => request(memberPath(id, userId), { method: "PUT" }),
    removeMember: (id: string, userId: string) => request(memberPath(id, userId), { method: "DELETE" }),
};
