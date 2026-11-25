import type {
    NextFunction,
    Request,
    Response,
} from "express";

import { AppError } from "../common/errors/app-error.js";
import { httpConfig } from "../config/http.js";

export function requireTrustedOrigin(req: Request, _res: Response, next: NextFunction) {
    const origin = req.get("Origin");

    if (origin && origin !== httpConfig.frontendOrigin) {
        next(new AppError({
            statusCode: 403,
            code: "FORBIDDEN",
            message: "Origin not allowed.",
        }));

        return;
    }

    next();
}