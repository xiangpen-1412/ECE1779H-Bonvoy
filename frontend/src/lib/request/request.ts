import type { ApiFieldError } from "@/lib/api/api-types";
import {
    getAccessToken,
    getSessionVersion,
    invalidateAccessToken,
    setRefreshedAccessToken,
} from "@/lib/session/access-token";
import { ApiError, isApiError } from "../api/api-erros";
import { getBaseUrl } from "./request-config";

export type ApiRequestOptions = Omit<RequestInit, "body"> & {
    body?: unknown;
    auth?: boolean;
    skipAuthRefresh?: boolean;
}

const AUTH_REFRESHABLE_ERROR_CODES = new Set(["AUTH_TOKEN_EXPIRED"]);

const SESSION_INVALID_ERROR_CODES = new Set([
    "AUTH_REFRESH_TOKEN_INVALID",
    "AUTH_REFRESH_TOKEN_REVOKED",
    "AUTH_SESSION_EXPIRED",
    "AUTH_TOKEN_INVALID",
    "AUTH_ADMIN_ACCESS_DENIED",
    "AUTH_ACCOUNT_DISABLED",
    "AUTH_ACCOUNT_LOCKED",
    "AUTH_ACCOUNT_NOT_ACTIVE",
    "AUTH_EMAIL_VERIFICATION_REQUIRED",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
    if (value === null || typeof value !== "object") return false;
    
    return !Array.isArray(value);
}

function isApiFieldError(value: unknown): value is ApiFieldError {
    return (
        isRecord(value) &&
        typeof value.code === "string" &&
        typeof value.message === "string" &&
        (value.field === undefined || typeof value.field === "string")
    );
}

let activeRefreshPromise: Promise<void> | null = null;
let activeRefreshVersion: number | null = null;

export async function waitForActiveRefresh() {
    await activeRefreshPromise;
}

export function runSingleRefreshToken() {
    const sessionVersion = getSessionVersion();
    if (activeRefreshPromise && activeRefreshVersion === sessionVersion) return activeRefreshPromise;

    const refreshPromise = refreshAccessToken().finally(() => {
        if (activeRefreshPromise === refreshPromise) {
            activeRefreshPromise = null;
            activeRefreshVersion = null;
        }
    })

    activeRefreshPromise = refreshPromise;
    activeRefreshVersion = sessionVersion;
    return activeRefreshPromise;
}

export async function refreshAccessToken(): Promise<void> {
    const sessionVersion = getSessionVersion();
    try {
        const refreshResponse = await request ("/api/auth/token/refresh", {
            method: "POST",
            auth: false,
            skipAuthRefresh: true,
        });
        
        if (
            !isRecord(refreshResponse) ||
            typeof refreshResponse.accessToken !== "string" ||
            refreshResponse.accessToken.trim() === ""
        ) {
            throw new ApiError({
                kind: "contract",
                code: "API_RESPONSE_INVALID",
                message: "The server returned an invalid access token.",
            });
        }
        
        if (!setRefreshedAccessToken(refreshResponse.accessToken, sessionVersion)) {
            throw new DOMException("Session changed while refreshing the token.", "AbortError");
        }
    } catch (error) {
        if (getSessionVersion() === sessionVersion &&
            isApiError(error) && SESSION_INVALID_ERROR_CODES.has(error.code)) {
            invalidateAccessToken({
                code: error.code,
                message: error.message,
            });
        }
        
        throw error;
    }
}

export async function request<TResponse>(
    path: string,
    options: ApiRequestOptions = {},
): Promise<TResponse> {
    const sessionVersion = getSessionVersion();
    const auth = options.auth ?? true;
    const headers = new Headers(options.headers);
    
    const accessToken = getAccessToken();
    
    if (!headers.has("X-Request-Id")) {
        headers.set("X-Request-Id", `travel-${crypto.randomUUID()}`);
    }
    
    if (auth && accessToken) {
        headers.set("Authorization", `Bearer ${accessToken}`);
    } else {
        headers.delete("Authorization");
    }
    
    const body = options.body;
    let requestBody: BodyInit | null = null;
    
    if (body === undefined) {
        requestBody = null;
    } else if (body instanceof FormData) {
        requestBody = body;
        headers.delete("Content-Type");
    } else {
        requestBody = JSON.stringify(body);
        headers.set("Content-Type", "application/json");
    }
    
    const requestOptions = {...options}
    delete requestOptions.body;
    delete requestOptions.auth;
    delete requestOptions.skipAuthRefresh;
    
    let response: Response;
    let responseText: string;
    
    const url = `${getBaseUrl().replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

    try {
        response = await fetch(url, {
            ...requestOptions,
            headers,
            credentials: "include",
            body: requestBody,
        });
        
        responseText = await response.text();
    } catch (error) {
        if (options.signal?.aborted) throw error;

        throw new ApiError({
            kind: "network",
            code: "NETWORK_ERROR",
            message: "Network error occurred",
            cause: error,
        });
    }
    
    options.signal?.throwIfAborted();
    if (auth && getSessionVersion() !== sessionVersion) {
        throw new DOMException("Session changed while requesting data.", "AbortError");
    }

    const responseDetails = {
        status: response.status,
        requestId: response.headers.get("X-Request-Id") ?? undefined,
    };
    
    let parsedBody: unknown;
    
    try {
        parsedBody = JSON.parse(responseText);
    } catch (error) {
        throw new ApiError({
            ...responseDetails,
            kind: "contract",
            code: "API_RESPONSE_PARSE_ERROR",
            message: "The server returned an unreadable response.",
            cause: error,
        });
    }
    
    if (!isRecord(parsedBody) ||
        typeof parsedBody.success !== "boolean" ||
        typeof parsedBody.code !== "string" ||
        typeof parsedBody.message !== "string") {
        throw new ApiError({
            ...responseDetails,
            kind: "contract",
            code: "API_RESPONSE_INVALID",
            message: "The server returned an unexpected response format.",
        });
    }
    
    if (!parsedBody.success) {
        const errors = parsedBody.errors;
        let fieldErrors: ApiFieldError[] = [];
        
        if (errors !== undefined && errors !== null) {
            if (!Array.isArray(errors) || !errors.every(isApiFieldError)) {
                throw new ApiError({
                    ...responseDetails,
                    kind: "contract",
                    code: "API_RESPONSE_INVALID",
                    message: "The server returned an unexpected error format.",
                });
            }
            
            fieldErrors = errors;
        }
        
        const apiError = new ApiError({
            ...responseDetails,
            kind: "http",
            code: parsedBody.code,
            message: parsedBody.message,
            fieldErrors,
        });
        
        if (auth && !options.skipAuthRefresh &&
            AUTH_REFRESHABLE_ERROR_CODES.has(parsedBody.code) &&
            response.status === 401
        ) {
            // A late 401 may belong to the token that another request already refreshed.
            if (getAccessToken() === accessToken) {
                await runSingleRefreshToken();
            }
            options.signal?.throwIfAborted();
            if (getSessionVersion() !== sessionVersion) {
                throw new DOMException("Session changed while refreshing the token.", "AbortError");
            }

            return request<TResponse>(path, {
                ...options,
                skipAuthRefresh: true
            });
        }
        
        if (auth &&
            (
                SESSION_INVALID_ERROR_CODES.has(apiError.code) ||
                (response.status === 401 && AUTH_REFRESHABLE_ERROR_CODES.has(apiError.code))
            )
        ) {
            invalidateAccessToken({
                code: apiError.code,
                message: apiError.message,
            });
        }
        
        throw apiError;
    }
    
    if (!response.ok) {
        throw new ApiError({
            ...responseDetails,
            kind: "contract",
            code: "API_RESPONSE_STATUS_MISMATCH",
            message: "The server returned an inconsistent response status.",
        });
    }
    
    if (!("data" in parsedBody)) {
        throw new ApiError({
            ...responseDetails,
            kind: "contract",
            code: "API_RESPONSE_INVALID",
            message: "The server returned an unexpected response format.",
        });
    }
    
    return parsedBody.data as TResponse;
}