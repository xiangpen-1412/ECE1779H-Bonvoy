import { request } from "@/lib/request/request";

export type Profile = {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    bio: string | null;
    interests: string[];
};

type ProfileInput = Pick<Profile, "firstName" | "lastName" | "bio" | "interests">;

export const profileKey = (userId: string) => ["account", userId, "profile"] as const;

const endpoint = "/api/user/me";

export const profileApi = {
    get: (signal: AbortSignal) => request<Profile>(endpoint, { signal, cache: "no-store" }),
    update: (body: ProfileInput) => request<Profile>(endpoint, { method: "PATCH", body }),
};
