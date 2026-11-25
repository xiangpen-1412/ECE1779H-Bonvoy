import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

import { geoapifyPlaceIdSchema } from "../../place/schemas/place.schemas.js";
import { normalizePostTag } from "../post-tags.js";

const legacyTagSchema = z.string()
    .trim()
    .toLowerCase()
    .pipe(z.enum([
        "nature",
        "city",
        "history",
        "culture",
        "food",
        "beach",
        "hiking",
    ]));

const postTagsSchema = z.array(legacyTagSchema)
    .max(5)
    .transform((tags) => [...new Set(tags)]);

const locationFields = {
    placeId: geoapifyPlaceIdSchema.nullable().optional(),
    destinationId: z.uuid().nullable().optional(),
};

function hasOneLocation(input: { placeId?: string | null; destinationId?: string | null }) {
    return input.placeId === undefined || input.destinationId === undefined;
}

export const postCreateSchema = z.strictObject({
    ...locationFields,
    title: z.string().trim().min(1).max(120),
    content: z.string().trim().min(1).max(10_000),
    tags: postTagsSchema.default([]),
}).refine(hasOneLocation, {
    path: ["placeId"],
    error: "Provide either placeId or destinationId.",
});

export const postUpdateSchema = z.strictObject({
    ...locationFields,
    title: z.string().trim().min(1).max(120).optional(),
    content: z.string().trim().min(1).max(10_000).optional(),
    tags: postTagsSchema.optional(),
}).refine((data) => {
    return Object.values(data).some((value) => value !== undefined);
}, {
    error: "At least one post field must be provided.",
}).refine(hasOneLocation, {
    path: ["placeId"],
    error: "Provide either placeId or destinationId.",
});

export const postListSchema = z.strictObject({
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
    destinationId: z.uuid().optional(),
    authorId: z.uuid().optional(),
    tag: z.string().trim()
        .transform(normalizePostTag)
        .pipe(z.string().regex(/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u))
        .optional(),
});

const postPageSchema = postListSchema.pick({ page: true, pageSize: true });

const commentCreateSchema = z.strictObject({
    content: z.string().trim().min(1).max(1000),
});

export type PostPageInput = z.infer<typeof postPageSchema>;

export function parsePostPageInput(input: unknown) {
    return parsePostInput(postPageSchema, input);
}

export function parseCommentCreateInput(input: unknown) {
    return parsePostInput(commentCreateSchema, input);
}

export const postParamsSchema = z.strictObject({
    id: z.uuid(),
});

export type PostCreateInput = z.infer<typeof postCreateSchema>;
export type PostUpdateInput = z.infer<typeof postUpdateSchema>;
export type PostListInput = z.infer<typeof postListSchema>;

export function parsePostCreateInput(input: unknown) {
    return parsePostInput(postCreateSchema, input);
}

export function parsePostUpdateInput(input: unknown) {
    return parsePostInput(postUpdateSchema, input);
}

export function parsePostListInput(input: unknown) {
    return parsePostInput(postListSchema, input);
}

export function parsePostParams(input: unknown) {
    return parsePostInput(postParamsSchema, input);
}

function parsePostInput<T extends z.ZodType>(
    schema: T,
    input: unknown,
): z.output<T> {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Request parameters are invalid.",
            errors: result.error.issues.map((issue) => ({
                field: issue.path.join(".") || "input",
                code: issue.code,
                message: issue.message,
            })),
        });
    }

    return result.data;
}
