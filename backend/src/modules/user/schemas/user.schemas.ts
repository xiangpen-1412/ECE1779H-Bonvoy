import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

export const userSchemas = z.strictObject({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    interests: z.array(z.string().trim().min(1).max(100)).optional(),
}).refine((data) => {
    return Object.values(data).some(value => value !== undefined)
}, {
    error: "At least one profile field must be provided.",
})

export type UserUpdateInput = z.infer<typeof userSchemas>;

export function parseUserUpdateInput(input: unknown) {
    const result = userSchemas.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Request body is invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "body",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}
