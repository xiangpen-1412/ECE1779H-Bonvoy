import { z } from "zod";

import { AppError } from "../../../common/errors/app-error.js";

export const loginSchema = z.strictObject({
    email: z.string()
        .trim()
        .max(320, {
            error: "Email must not exceed 320 characters.",
        }).pipe(z.email({
            error: "Invalid email address.",
        })),
    password: z.string()
        .min(1, {
            error: "Password is required.",
        })
        .max(128, {
            error: "Password must not exceed 128 characters.",
        }),
    rememberMe: z.boolean().default(false),
})

export type LoginInput = z.infer<typeof loginSchema>;

export function parseLoginInput(input: unknown): LoginInput {
    const result = loginSchema.safeParse(input);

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

export const registerSchema = z.strictObject({
    email: loginSchema.shape.email,
    password: z.string()
        .min(8)
        .max(128),
    firstName: z.string()
        .trim()
        .min(1)
        .max(100),
    lastName: z.string()
        .trim()
        .min(1)
        .max(100),
});

export const verifyEmailSchema = z.strictObject({
    token: z.string()
        .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid verification token."),
});

const authEmailSchema = z.strictObject({
    email: loginSchema.shape.email,
});

const resetPasswordSchema = z.strictObject({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid password reset token."),
    password: registerSchema.shape.password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export function parseRegisterInput(input: unknown) {
    return parseAuthInput(registerSchema, input);
}

export function parseVerifyEmailInput(input: unknown) {
    return parseAuthInput(verifyEmailSchema, input);
}

export function parseAuthEmailInput(input: unknown) {
    return parseAuthInput(authEmailSchema, input);
}

export function parseResetPasswordInput(input: unknown) {
    return parseAuthInput(resetPasswordSchema, input);
}

function parseAuthInput<T extends z.ZodType>(
    schema: T,
    input: unknown,
): z.output<T> {
    const result = schema.safeParse(input);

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
