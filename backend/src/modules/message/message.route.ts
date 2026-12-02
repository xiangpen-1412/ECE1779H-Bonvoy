import { TLSSocket } from "node:tls";
import { Router, type Request, type Response } from "express";
import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { httpConfig } from "../../config/http.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { getGroupConversation, listGroupMessages, sendGroupMessage } from "./group-message.service.js";
import { findConversationId, getConversation, listConversations, listMessages, sendMessage, startConversation } from "./message.service.js";

export const messageRouter = Router();

const uuid = z.uuid().transform(value => value.toLowerCase());
const threadParams = z.strictObject({ id: uuid });
const recipientParams = z.strictObject({ recipientId: uuid });
const pageLimit = z.string().regex(/^(?:[1-9]|[1-4][0-9]|50)$/).transform(Number).default(25);
const inboxCursor = z.string().max(61).transform(value => value.split("/"))
    .pipe(z.tuple([z.iso.datetime({ precision: 3 }), uuid]))
    .transform(([date, id]) => ({ lastMessageAt: new Date(date), id }));
const inboxQuery = z.strictObject({ limit: pageLimit, cursor: inboxCursor.optional() });
const historyQuery = z.strictObject({ limit: pageLimit, cursor: uuid.optional(), after: uuid.optional() })
    .refine(query => !(query.cursor && query.after), "Choose one message cursor.");
const sendFields = {
    clientMessageId: uuid,
    body: z.string().trim().min(1).max(2000).refine(
        value => !/[\u0000\uD800-\uDFFF]/u.test(value),
        "Enter valid message text.",
    ),
};
const sendInput = z.strictObject(sendFields);
const startInput = z.strictObject({ recipientId: uuid, ...sendFields });

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Messaging request is invalid.",
            errors: result.error.issues.map(issue => ({
                field: issue.path.join(".") || "input",
                code: issue.code,
                message: issue.message,
            })),
        });
    }
    return result.data;
}

function viewer(req: Request) {
    if (!req.auth) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_TOKEN_MISSING",
            message: "Authentication is required.",
        });
    }
    return req.auth.userId;
}

function sendResult<T>(req: Request, res: Response, data: T, status = 200) {
    const body = ResultBodyFactory.ok(data);
    body.path = req.baseUrl + req.path;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(status).json(body);
}

function hasHttpsFrontendOrigin() {
    try {
        const origin = new URL(httpConfig.frontendOrigin);
        return origin.protocol === "https:" && origin.origin === httpConfig.frontendOrigin;
    } catch {
        return false;
    }
}

messageRouter.use((req, _res, next) => {
    if (process.env.ENABLE_PRIVATE_MESSAGING !== "true"
        || !(req.socket instanceof TLSSocket)
        || req.socket.encrypted !== true
        || !hasHttpsFrontendOrigin()) {
        return next(new AppError({
            statusCode: 404,
            code: "PRIVATE_MESSAGING_UNAVAILABLE",
            message: "Private messaging is unavailable.",
        }));
    }

    next();
});

messageRouter.use(requireTrustedOrigin);

messageRouter.get("/availability", (req, res) => {
    viewer(req);
    res.set("Cache-Control", "private, no-store");
    sendResult(req, res, { enabled: true });
});

messageRouter.get("/", async (req, res) => {
    const { limit, cursor } = parse(inboxQuery, req.query);
    sendResult(req, res, await listConversations(viewer(req), limit, cursor));
});

messageRouter.post("/", requireJsonBody, async (req, res) => {
    const { recipientId, ...input } = parse(startInput, req.body);
    sendResult(req, res, await startConversation(viewer(req), recipientId, input), 201);
});

messageRouter.get("/with/:recipientId", async (req, res) => {
    const { recipientId } = parse(recipientParams, req.params);
    const conversationId = await findConversationId(viewer(req), recipientId);
    res.set("Cache-Control", "private, no-store");
    sendResult(req, res, { conversationId });
});

messageRouter.get("/groups/:id", async (req, res) => {
    const { id } = parse(threadParams, req.params);
    sendResult(req, res, await getGroupConversation(viewer(req), id));
});

messageRouter.get("/groups/:id/messages", async (req, res) => {
    const { id } = parse(threadParams, req.params);
    const { limit, cursor, after } = parse(historyQuery, req.query);
    sendResult(req, res, await listGroupMessages(viewer(req), id, limit, after ?? cursor, after !== undefined));
});

messageRouter.post("/groups/:id/messages", requireJsonBody, async (req, res) => {
    const { id } = parse(threadParams, req.params);
    sendResult(req, res, await sendGroupMessage(viewer(req), id, parse(sendInput, req.body)), 201);
});

messageRouter.get("/:id", async (req, res) => {
    const { id } = parse(threadParams, req.params);
    sendResult(req, res, await getConversation(viewer(req), id));
});

messageRouter.get("/:id/messages", async (req, res) => {
    const { id } = parse(threadParams, req.params);
    const { limit, cursor, after } = parse(historyQuery, req.query);
    sendResult(req, res, await listMessages(viewer(req), id, limit, after ?? cursor, after !== undefined));
});

messageRouter.post("/:id/messages", requireJsonBody, async (req, res) => {
    const { id } = parse(threadParams, req.params);
    sendResult(req, res, await sendMessage(viewer(req), id, parse(sendInput, req.body)), 201);
});
