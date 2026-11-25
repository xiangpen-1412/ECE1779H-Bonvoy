import { randomUUID } from "node:crypto";

import type {
    NextFunction,
    Request,
    Response,
} from "express";

const REQUEST_ID_HEADER = "X-Request-Id";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
    const requestIdFromHeader = req.get(REQUEST_ID_HEADER);

    let requestId: string;

    if (requestIdFromHeader !== undefined && REQUEST_ID_PATTERN.test(requestIdFromHeader)) {
        requestId = requestIdFromHeader;
    } else {
        requestId = randomUUID();
    }

    res.locals.requestId = requestId;
    res.set(REQUEST_ID_HEADER, requestId);

    next();
}