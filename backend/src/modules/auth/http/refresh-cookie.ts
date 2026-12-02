import type {
    CookieOptions,
    Request,
    Response,
} from "express";

import { httpConfig } from "../../../config/http.js";

const REFRESH_COOKIE_NAME = "refresh_token";

const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9._-]{10,100}$/;

const refreshCookieOptions: CookieOptions = {
    httpOnly: true,
    secure: URL.parse(httpConfig.frontendOrigin)?.protocol === "https:",
    sameSite: "lax",
    path: "/api/auth",
}

export function getRefreshCookie(req: Request) {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];

    if (typeof token !== "string" || !REFRESH_TOKEN_PATTERN.test(token)) {
        return undefined;
    }

    return token;
}

export function setRefreshCookie(
    res: Response,
    token: string,
    expiresAt: Date,
    rememberMe: boolean,
) {
    const options: CookieOptions = {
        ...refreshCookieOptions,
    };

    if (rememberMe) {
        const remainingMilliseconds = expiresAt.getTime() - Date.now();

        if (!Number.isFinite(remainingMilliseconds) || remainingMilliseconds <= 0) {
            throw new Error("Refresh cookie expiration must be in the future.");
        }

        options.maxAge = remainingMilliseconds;
    }

    res.cookie(REFRESH_COOKIE_NAME, token, options);
}

export const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
