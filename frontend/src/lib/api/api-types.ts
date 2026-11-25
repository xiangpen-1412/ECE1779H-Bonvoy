export type ApiFieldError = {
    field?: string;
    code: string;
    message: string;
};

type ApiResponseMetadata = {
    path?: string;
    method?: string;
    requestId?: string;
    traceId?: string;
    timestamp?: string;
}

export type ApiSuccessResponse<T> = ApiResponseMetadata & {
    success: true;
    code: string;
    message: string;
    data: T;
    errors?: never;
}

export type ApiErrorResponse = ApiResponseMetadata & {
    success: false;
    code: string;
    message: string;
    data?: null;
    errors?: ApiFieldError[];
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;