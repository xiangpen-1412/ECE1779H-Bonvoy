import { publishSessionInvalid } from "./session-events";
import type { SessionInvalidDetail } from "./session-events";

type AccessToken = string | null;

export let accessToken: AccessToken = null;
let sessionVersion = 0;

export const getSessionVersion = () => {return sessionVersion;}

export const getAccessToken = () => {return accessToken;}

export const setAccessToken = (token: AccessToken) => {
    sessionVersion += 1;
    accessToken = token;
}

export const setRefreshedAccessToken = (token: string, expectedVersion: number) => {
    if (sessionVersion !== expectedVersion) return false;

    accessToken = token;
    return true;
}

export const clearAccessToken = () => {
    sessionVersion += 1;
    accessToken = null;
}

export const invalidateAccessToken = (detail: SessionInvalidDetail) => {
    clearAccessToken();
    publishSessionInvalid(detail);
}