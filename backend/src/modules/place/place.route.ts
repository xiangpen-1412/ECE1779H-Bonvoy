import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { geoapifyPlaceIdSchema, parsePlaceSearchInput } from "./schemas/place.schemas.js";
import { searchPlaces } from "./services/place.service.js";
import { lookupDestinationPhoto } from "../destination/services/destination-photo-provider.js";

export const placeRouter = Router();

const placeSearchLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => {
        next(new AppError({
            statusCode: 429,
            code: "PLACE_SEARCH_RATE_LIMITED",
            message: "Too many place searches. Please try again later.",
        }));
    },
});

placeRouter.get("/search", placeSearchLimiter, async (req, res) => {
    const input = parsePlaceSearchInput(req.query);
    const result = await searchPlaces(input.q);
    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

const placePhotoLimiter = rateLimit({
    windowMs: 60_000,
    limit: 40,
    standardHeaders: "draft-8",
    legacyHeaders: false,
});

placeRouter.get("/:id/photo", placePhotoLimiter, async (req, res) => {
    const id = geoapifyPlaceIdSchema.safeParse(req.params.id);
    if (!id.success) throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Invalid place identifier.",
    });
    const photo = await lookupDestinationPhoto({ provider: "geoapify", canonicalPlaceId: id.data });
    const body = ResultBodyFactory.ok({ photo });
    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(200).json(body);
});
