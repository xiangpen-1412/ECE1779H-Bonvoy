import type {
    NextFunction,
    Request,
    Response,
} from "express";

import { AppError } from "../common/errors/app-error.js";
import { ResultBodyFactory } from "../common/response/result-body-factory.js";

import type {
    FailureResult,
    ResultError,
} from "../common/response/result-body.js";

export function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction,
): void {
    if (res.headersSent) {
        next(err);

        return;
    }

    let statusCode = 500;
    let code = "INTERNAL_SERVER_ERROR";
    let message = "An unexpected error occurred.";
    let errors: ResultError[] | undefined;

    if (
        err instanceof AppError &&
        Number.isInteger(err.statusCode) &&
        err.statusCode >= 400 &&
        err.statusCode < 500
    ) {
        statusCode = err.statusCode;
        code = err.code;
        message = err.message;
        errors = err.errors;
    } else if (
        err instanceof AppError &&
        err.statusCode === 503 &&
        (
            err.code === "PLACE_SEARCH_NOT_CONFIGURED" ||
            err.code === "PLACE_SERVICE_UNAVAILABLE" ||
            err.code === "MAIL_DELIVERY_FAILED" ||
            err.code === "PASSWORD_RESET_UNAVAILABLE" ||
            err.code === "STORAGE_NOT_CONFIGURED" ||
            err.code === "STORAGE_UNAVAILABLE" ||
            err.code === "GITHUB_NOT_CONFIGURED" ||
            err.code === "GITHUB_UNAVAILABLE" ||
            err.code === "BACKUPS_NOT_CONFIGURED" ||
            err.code === "BACKUPS_UNAVAILABLE"
        )
    ) {
        statusCode = err.statusCode;
        code = err.code;
        message = err.message;
    } else if (
        err instanceof SyntaxError &&
        "type" in err &&
        err.type === "entity.parse.failed"
    ) {
        statusCode = 400;
        code = "INVALID_JSON";
        message = "Request body must contain valid JSON.";
    } else if (
        typeof err === "object" &&
        err !== null &&
        "type" in err &&
        err.type === "entity.too.large"
    ) {
        statusCode = 413;
        code = "PAYLOAD_TOO_LARGE";
        message = "Request body is too large.";
    } else if (
        typeof err === "object" &&
        err !== null &&
        "type" in err &&
        (
            err.type === "charset.unsupported" ||
            err.type === "encoding.unsupported"
        )
    ) {
        statusCode = 415;
        code = "UNSUPPORTED_MEDIA_TYPE";
        message = "Request body uses an unsupported charset or encoding.";
    }

    const body: FailureResult = ResultBodyFactory.failure(
        code,
        message,
        errors,
    );

    body.path = req.path;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(statusCode).json(body);
}
