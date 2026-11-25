import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";
import { geoapifyPlaceIdSchema } from "../../place/schemas/place.schemas.js";

const ratingSchema = z.strictObject({ rating: z.number().int().min(1).max(5).nullable() });
const placeParamsSchema = z.strictObject({ placeId: geoapifyPlaceIdSchema });

function parseVisitInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Visit parameters are invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "input",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}

export function parseVisitRating(input: unknown) {
    return parseVisitInput(ratingSchema, input);
}

export function parseVisitPlaceParams(input: unknown) {
    return parseVisitInput(placeParamsSchema, input);
}
