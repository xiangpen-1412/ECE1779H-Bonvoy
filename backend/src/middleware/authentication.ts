import type {NextFunction, Request, Response,} from "express";

import { jwtConfig } from "../config/jwt.js";
import {AppError} from "../common/errors/app-error.js";
import {authenticateAccessToken} from "../modules/auth/services/auth.service.js";

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
    return authenticateRequest(req, next, jwtConfig.audience);
}

export function requireAdminAuth(req: Request, _res: Response, next: NextFunction) {
    return authenticateRequest(req, next, jwtConfig.adminAudience);
}

async function authenticateRequest(
    req: Request,
    next: NextFunction,
    audience: string,
): Promise<void> {
    try {
        const authorization = req.get("Authorization");

        if (!authorization) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authorization header is missing.",
            });
        }

        const pattern = /^Bearer[ \t]+(\S+)$/i;
        const match = pattern.exec(authorization.trim());

        const token = match?.[1];

        if (!token) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_INVALID",
                message: "Authorization header must use the Bearer scheme.",
            });
        }

        req.auth = await authenticateAccessToken(token, audience);

        next();
    } catch (error) {
        next(error);
    }
}