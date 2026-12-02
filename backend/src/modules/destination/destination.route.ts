import { Router } from "express";

import { ResultBodyFactory } from "../../common/response/result-body-factory.js";

import {
    parseDestinationListInput,
    parseDestinationParams,
} from "./schemas/destination.schemas.js";
import {
    getDestinations,
    getDestination,
    getDestinationPhoto,
    getDestinationPreview,
} from "./services/destination.service.js";

import { AppError } from "../../common/errors/app-error.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { parseVisitRating, parseVisitPlaceParams } from "./schemas/visit.schemas.js";
import { saveVisit, saveVisitByPlace, removeVisit } from "./services/visit.service.js";

export const destinationRouter = Router();

destinationRouter.get("/", async (req, res) => {
    const input = parseDestinationListInput(req.query);
    const result = await getDestinations(input);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

destinationRouter.get("/:id", async (req, res) => {
    const input = parseDestinationParams(req.params);
    const result = await getDestination(input.id);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

destinationRouter.get("/:id/photo", async (req, res) => {
    const { id } = parseDestinationParams(req.params);
    const body = ResultBodyFactory.ok(await getDestinationPhoto(id));

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

destinationRouter.get("/:id/preview", async (req, res) => {
    const { id } = parseDestinationParams(req.params);
    const body = ResultBodyFactory.ok(await getDestinationPreview(id));
    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(200).json(body);
});

destinationRouter.put(
    "/:id/visit",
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

        const { id } = parseDestinationParams(req.params);
        const { rating } = parseVisitRating(req.body);
        const result = await saveVisit(identity.userId, id, rating);
        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

destinationRouter.put(
    "/by-place/:placeId/visit",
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

        const { placeId } = parseVisitPlaceParams(req.params);
        const { rating } = parseVisitRating(req.body);
        const result = await saveVisitByPlace(identity.userId, placeId, rating);
        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

destinationRouter.delete(
    "/:id/visit",
    requireTrustedOrigin,
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const { id } = parseDestinationParams(req.params);
        const result = await removeVisit(identity.userId, id);
        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);
