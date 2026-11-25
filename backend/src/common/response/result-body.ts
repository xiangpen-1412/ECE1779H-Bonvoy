export type ResultError = {
    field?: string;
    code: string;
    message: string;
}

export type ResultMetadata = {
    timestamp: string;
    path?: string;
    method?: string;
    requestId?: string;
    traceId?: string;
}

export type SuccessResult<T> = ResultMetadata & {
    success: true;
    code: string;
    message: string;
    data: T;
    errors?: never
}

export type FailureResult  = ResultMetadata & {
    success: false;
    code: string;
    message: string;
    data: null;
    errors?: ResultError[];
}

export type ResultBody<T> = SuccessResult<T> | FailureResult;