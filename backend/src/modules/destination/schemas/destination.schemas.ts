import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

export const destinationListSchema = z.strictObject({
    page: z.string()
        .regex(/^[1-9]\d*$/)
        .transform(Number)
        .pipe(z.number().int().max(100_000))
        .default(1),
    pageSize: z.string()
        .regex(/^[1-9]\d*$/)
        .transform(Number)
        .pipe(z.number().int().max(50))
        .default(20),
    q: z.string().trim().min(1).max(100).optional(),
    tag: z.string().trim().toLowerCase().min(1).max(100).optional(),
});

export const destinationParamsSchema = z.strictObject({
    id: z.uuid(),
});

export type DestinationListInput = z.infer<typeof destinationListSchema>;

export function parseDestinationListInput(input: unknown) {
    const result = destinationListSchema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Query parameters are invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "query",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}

export function parseDestinationParams(input: unknown) {
    const result = destinationParamsSchema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Destination ID must be a valid UUID.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "params",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}
