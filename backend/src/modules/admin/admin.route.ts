import { Router } from "express";
import type { Request, Response } from "express";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireAdminAuth } from "../../middleware/authentication.js";
import { loginRateLimiter } from "../../middleware/login-rate-limit.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { parseLoginInput } from "../auth/schemas/auth.schema.js";
import { login } from "../auth/services/login.service.js";
import { getCloudOverview } from "./overview.service.js";
import { getRequestDetails, getRequestMetrics } from "./requests.service.js";
import { parseDetailFilters, parseRequestFilters } from "./requests.schema.js";

export const adminRouter = Router();

adminRouter.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
});

function sendResult<T>(req: Request, res: Response, result: T) {
    const body = ResultBodyFactory.ok(result);
    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(200).json(body);
}

adminRouter.post("/login", loginRateLimiter, requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const session = await login(parseLoginInput(req.body), "admin");
    sendResult(req, res, { accessToken: session.data.accessToken });
});

adminRouter.use(requireAdminAuth, (req, _res, next) => {
    if (!req.auth || req.auth.userId !== process.env.ADMIN_USER_ID) {
        throw new AppError({
            statusCode: 403, code: "ADMIN_ACCESS_DENIED", message: "This account cannot view the cloud dashboard.",
        });
    }
    next();
});

adminRouter.get("/overview", async (req, res) => {
    sendResult(req, res, await getCloudOverview());
});

adminRouter.get("/requests", async (req, res) => {
    sendResult(req, res, await getRequestMetrics(parseRequestFilters(req.query)));
});

adminRouter.get("/requests/details", async (req, res) => {
    sendResult(req, res, await getRequestDetails(parseDetailFilters(req.query)));
});
