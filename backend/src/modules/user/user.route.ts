import { Router } from "express";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";

import { getProfile, updateProfile } from "./services/profile.service.js";
import { parseUserUpdateInput } from "./schemas/user.schemas.js";

import { getBookmarks } from "../post/services/bookmark.service.js";
import { parsePostPageInput } from "../post/schemas/post.schemas.js";

import { getVisits } from "../destination/services/visit.service.js";

export const userRouter = Router();

userRouter.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

userRouter.get("/me", async (req, res) => {
    const identity = req.auth;

    if (!identity) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_TOKEN_MISSING",
            message: "Authentication is required.",
        });
    }

    const result = await getProfile(identity.userId);
    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

userRouter.get(
    "/me/bookmarks",
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const input = parsePostPageInput(req.query);
        const result = await getBookmarks(identity.userId, input);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

userRouter.patch(
    "/me",
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const input = parseUserUpdateInput(req.body);
        const result = await updateProfile(identity.userId, input);

        const body = ResultBodyFactory.ok(
            result,
            "Profile updated successfully.",
        );

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

userRouter.get(
    "/me/visits",
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const input = parsePostPageInput(req.query);
        const result = await getVisits(identity.userId, input);
        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);
