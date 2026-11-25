import type { ApiFieldError } from "./api-types";

export type ApiErrorKind =
    | "network"
    | "http"
    | "contract";

type ApiErrorOption = {
    kind: ApiErrorKind;
    code: string;
    message: string;
    status?: number;
    fieldErrors?: ApiFieldError[];
    path?: string;
    method?: string;
    requestId?: string;
    traceId?: string;
    cause?: unknown;
}

export class ApiError extends Error {
    readonly kind: ApiErrorKind;
    readonly code: string;
    readonly status?: number;
    readonly fieldErrors: ApiFieldError[];
    readonly path?: string;
    readonly method?: string;
    readonly requestId?: string;
    readonly traceId?: string;
    
    constructor(options: ApiErrorOption) {
        super(options.message, { cause: options.cause });
        this.name = "ApiError";
        this.kind = options.kind;
        this.code = options.code;
        this.status = options.status;
        this.fieldErrors = options.fieldErrors ?? [];
        this.path = options.path;
        this.method = options.method;
        this.requestId = options.requestId;
        this.traceId = options.traceId;
    }
}

export function isApiError(error: unknown) : error is ApiError {
    return error instanceof ApiError;
}
