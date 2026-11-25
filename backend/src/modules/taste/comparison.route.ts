import { Router, type Request } from "express";
import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { geoapifyPlaceIdSchema } from "../place/schemas/place.schemas.js";
import { saveComparison, suggestComparison } from "./services/comparison.service.js";

const destinationId = z.uuid().transform((value) => value.toLowerCase());
const suggestionSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("destination"), placeId: destinationId }),
    z.strictObject({ kind: z.literal("restaurant"), placeId: geoapifyPlaceIdSchema }),
]);
const comparisonSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("destination"), placeId: destinationId, otherPlaceId: destinationId, preferredPlaceId: destinationId }),
    z.strictObject({ kind: z.literal("restaurant"), placeId: geoapifyPlaceIdSchema, otherPlaceId: geoapifyPlaceIdSchema, preferredPlaceId: geoapifyPlaceIdSchema }),
]);

function userId(req: Request) {
    if (req.auth) return req.auth.userId;
    throw new AppError({ statusCode: 401, code: "AUTH_TOKEN_MISSING", message: "Authentication is required." });
}

function invalidComparison() {
    return new AppError({ statusCode: 400, code: "VALIDATION_ERROR", message: "The place comparison is invalid." });
}

export const comparisonRouter = Router();

comparisonRouter.get("/", async (req, res) => {
    const input = suggestionSchema.safeParse(req.query);
    if (!input.success) throw invalidComparison();

    const { kind, placeId } = input.data;
    const candidate = await suggestComparison(userId(req), kind, placeId);
    res.json(ResultBodyFactory.ok({ candidate }));
});

comparisonRouter.put("/", requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const input = comparisonSchema.safeParse(req.body);
    if (!input.success) throw invalidComparison();

    const { kind, placeId, otherPlaceId, preferredPlaceId } = input.data;
    if (placeId === otherPlaceId || (preferredPlaceId !== placeId && preferredPlaceId !== otherPlaceId)) throw invalidComparison();

    await saveComparison(userId(req), kind, placeId, otherPlaceId, preferredPlaceId);
    res.json(ResultBodyFactory.ok({ saved: true }));
});
