import { randomUUID } from "node:crypto";
import {errors, JWTPayload, jwtVerify, SignJWT} from "jose";

import { AppError } from "../../../common/errors/app-error.js";
import { jwtConfig } from "../../../config/jwt.js";

type AccessTokenInput = {
    userId: string;
    sessionId: string;
};

type IssuedAccessToken = {
    accessToken: string;
    tokenType: "Bearer";
    expiresIn: number;
    expiresAt: string;
}

export type VerifiedAccessToken = {
    userId: string;
    sessionId: string;
    tokenId: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUUID(value: unknown): value is string {
    return typeof value === "string" && UUID_PATTERN.test(value);
}

export async function issueAccessToken(input: AccessTokenInput, audience = jwtConfig.audience, ttlSeconds = jwtConfig.accessTokenTtlSeconds): Promise<IssuedAccessToken> {
    if (!isUUID(input.userId) || !isUUID(input.sessionId)) {
        throw new Error("Invalid user ID or session ID.");
    }

    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + ttlSeconds;

    const accessToken = await new SignJWT({
        type: "access",
        sid: input.sessionId,
    }).setProtectedHeader({alg: "HS256", typ: "JWT"})
        .setSubject(input.userId)
        .setIssuer(jwtConfig.issuer)
        .setAudience(audience)
        .setIssuedAt(issuedAt)
        .setExpirationTime(expiresAt)
        .setJti(randomUUID())
        .sign(jwtConfig.key);

    return {
        accessToken,
        tokenType: "Bearer",
        expiresIn: ttlSeconds,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
    }
}

export async function verifyAccessToken(token: string, audience = jwtConfig.audience): Promise<VerifiedAccessToken> {
    try {
        const { payload } = await jwtVerify(token, jwtConfig.key, {
            algorithms: ["HS256"],
            issuer: jwtConfig.issuer,
            audience,
            typ: "JWT",
            requiredClaims: [
                "sub",
                "type",
                "sid",
                "jti",
                "iat",
                "exp"
            ]
        });

        if (payload.type !== "access" || !isUUID(payload.sid) || !isUUID(payload.jti) || !isUUID(payload.sub)) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_INVALID",
                message: "Access token is invalid.",
            });
        }

        return {
            userId: payload.sub,
            sessionId: payload.sid,
            tokenId: payload.jti,
        };

    } catch (error) {
        if (error instanceof errors.JWTExpired) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_EXPIRED",
                message: "Access token has expired.",
            });
        }

        if (error instanceof errors.JOSEError) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_INVALID",
                message: "Access token is invalid.",
            });
        }

        throw error;
    }
}