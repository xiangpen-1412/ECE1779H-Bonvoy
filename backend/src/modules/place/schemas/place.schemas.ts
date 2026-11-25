import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

export const geoapifyPlaceIdSchema = z.string().trim().min(1).max(1024)
    .regex(/^[A-Za-z0-9_-]+$/);

const placeSearchSchema = z.strictObject({
    q: z.string().trim().min(2).max(120),
});

export function parsePlaceSearchInput(input: unknown) {
    const result = placeSearchSchema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Place search parameters are invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "query",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}
