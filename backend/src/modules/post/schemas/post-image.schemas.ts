import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

export const postImageQuerySchema = z.strictObject({
    download: z.enum(["true", "false"])
        .transform((value) => value === "true")
        .default(false),
});

export function parsePostImageQuery(input: unknown) {
    const result = postImageQuerySchema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Image query parameters are invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "query",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}
