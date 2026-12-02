import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { geoapifyPlaceIdSchema } from "../place/schemas/place.schemas.js";
import {
    getDestinationItems,
    getDestinationRecommendations,
    getRecommendations,
    getRestaurant,
    getRestaurants,
    rateDestination,
    rateRestaurant,
} from "./services/taste.service.js";

export const tasteRouter = Router();

const placeLookupLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    keyGenerator: userId,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError({
        statusCode: 429,
        code: "PLACE_SEARCH_RATE_LIMITED",
        message: "Too many place lookups. Please try again later.",
    })),
});

const idsQuery = z.strictObject({
    ids: z.string().max(1849).transform(value => value.split(",")).pipe(z.array(z.uuid()).min(1).max(50)),
});
const location = z.string().trim().min(2).max(120).optional();
const restaurantQuery = z.strictObject({ location, q: z.string().trim().min(2).max(120).optional() });
const recommendationsQuery = z.strictObject({ location, kind: z.literal("destination").optional() });
const destinationParams = z.strictObject({ id: z.uuid() });
const restaurantParams = z.strictObject({ id: geoapifyPlaceIdSchema });
const ratingInput = z.strictObject({ rating: z.enum(["liked", "okay", "disliked"]).nullable() });

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Taste request parameters are invalid.",
            errors: result.error.issues.map(issue => ({
                field: issue.path.join(".") || "input",
                code: issue.code,
                message: issue.message,
            })),
        });
    }
    return result.data;
}

function userId(req: Request) {
    if (!req.auth) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_TOKEN_MISSING",
            message: "Authentication is required.",
        });
    }
    return req.auth.userId;
}

function send<T>(req: Request, res: Response, data: T) {
    const body = ResultBodyFactory.ok(data);
    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(200).json(body);
}

tasteRouter.get("/destinations", async (req, res) => {
    const { ids } = parse(idsQuery, req.query);
    const uniqueIds = [...new Set(ids.map(id => id.toLowerCase()))];
    send(req, res, await getDestinationItems(userId(req), uniqueIds));
});

tasteRouter.put("/destinations/:id/rating", requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const { id } = parse(destinationParams, req.params);
    const { rating } = parse(ratingInput, req.body);
    send(req, res, await rateDestination(userId(req), id, rating));
});

tasteRouter.get("/restaurants", placeLookupLimiter, async (req, res) => {
    const input = parse(restaurantQuery, req.query);
    send(req, res, await getRestaurants(userId(req), input));
});

tasteRouter.get("/restaurants/:id", placeLookupLimiter, async (req, res) => {
    const { id } = parse(restaurantParams, req.params);
    send(req, res, await getRestaurant(userId(req), id));
});

tasteRouter.put("/restaurants/:id/rating", placeLookupLimiter, requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const { id } = parse(restaurantParams, req.params);
    const { rating } = parse(ratingInput, req.body);
    send(req, res, await rateRestaurant(userId(req), id, rating));
});

tasteRouter.get("/recommendations", placeLookupLimiter, async (req, res) => {
    const { kind, location } = parse(recommendationsQuery, req.query);
    const viewer = userId(req);
    const recommendations = kind === "destination"
        ? { destinations: await getDestinationRecommendations(viewer) }
        : await getRecommendations(viewer, location);
    send(req, res, recommendations);
});
