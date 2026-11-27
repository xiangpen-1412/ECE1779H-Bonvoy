import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";

const method = z.string().regex(/^[A-Z][A-Z0-9-]{0,31}$/);
const filters = z.strictObject({
    windowMinutes: z.enum(["5", "10", "15"]).default("15").transform(Number),
    method: method.optional(),
    status: z.string().regex(/^[1-5]\d\d$/).transform(Number).optional(),
    outcome: z.enum(["success", "failure"]).optional(),
    asOf: z.iso.datetime({ offset: true }).optional(),
    page: z.string().regex(/^[1-9]\d{0,5}$/).default("1").transform(Number),
});

const details = filters.extend({ method, route: z.string().min(1).max(256) });

export type RequestFilters = z.infer<typeof filters>;
export type DetailFilters = z.infer<typeof details>;

function parse<T>(schema: z.ZodType<T>, query: unknown) {
    const result = schema.safeParse(query);
    if (!result.success) {
        throw new AppError({
            statusCode: 400, code: "VALIDATION_ERROR", message: "Invalid request monitoring filters.",
        });
    }
    return result.data;
}

export function parseRequestFilters(query: unknown) {
    return parse(filters, query);
}

export function parseDetailFilters(query: unknown) {
    return parse(details, query);
}
