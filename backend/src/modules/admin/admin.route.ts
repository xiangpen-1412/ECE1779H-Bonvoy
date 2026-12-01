import { Router } from "express";
import { z } from "zod";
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
import { listAdminUsers, listAdminUserPosts, setAdminUserDisabled } from "./users.service.js";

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

adminRouter.use(requireAdminAuth);

adminRouter.get("/overview", async (req, res) => {
    sendResult(req, res, await getCloudOverview());
});

adminRouter.get("/requests", async (req, res) => {
    sendResult(req, res, await getRequestMetrics(parseRequestFilters(req.query)));
});

adminRouter.get("/requests/details", async (req, res) => {
    sendResult(req, res, await getRequestDetails(parseDetailFilters(req.query)));
});

const pageParam = z.string().regex(/^[1-9]\d{0,5}$/).default("1").transform(Number);
const searchParams = z.object({ q: z.string().trim().max(320).default(""), page: pageParam });
const statusInput = z.object({ disabled: z.boolean() });

function parse<T>(schema: z.ZodType<T>, input: unknown) {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError({ statusCode: 400, code: "VALIDATION_ERROR", message: "Invalid account request." });
    }
    return result.data;
}

adminRouter.get("/users", async (req, res) => {
    const { q, page } = parse(searchParams, req.query);
    sendResult(req, res, await listAdminUsers(q, page));
});

adminRouter.get("/users/:id/posts", async (req, res) => {
    const id = parse(z.uuid(), req.params.id);
    sendResult(req, res, await listAdminUserPosts(id, parse(pageParam, req.query.page)));
});

adminRouter.patch("/users/:id/status", requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const id = parse(z.uuid(), req.params.id);
    const { disabled } = parse(statusInput, req.body);
    sendResult(req, res, await setAdminUserDisabled(id, disabled));
});
