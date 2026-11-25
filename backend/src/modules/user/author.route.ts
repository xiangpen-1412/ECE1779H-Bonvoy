import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { parsePostPageInput } from "../post/schemas/post.schemas.js";
import { getAuthor, listConnections, setFollowing } from "./services/follow.service.js";

export const authorRouter = Router();

function getAuthorIds(req: Request) {
    const viewerId = req.auth?.userId;
    if (!viewerId) {
        throw new AppError({ statusCode: 401, code: "AUTH_TOKEN_MISSING", message: "Authentication is required." });
    }

    if (req.params.id === "me") return { viewerId, authorId: viewerId };
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) {
        throw new AppError({ statusCode: 400, code: "VALIDATION_ERROR", message: "Author ID must be a UUID." });
    }
    return { viewerId, authorId: id.data };
}

function sendResult<T>(req: Request, res: Response, result: T) {
    const body = ResultBodyFactory.ok(result);
    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;
    if (typeof res.locals.requestId === "string") body.requestId = res.locals.requestId;
    res.status(200).json(body);
}

authorRouter.get("/:id", async (req, res) => {
    const { viewerId, authorId } = getAuthorIds(req);
    sendResult(req, res, await getAuthor(viewerId, authorId));
});

authorRouter.put("/:id/follow", requireTrustedOrigin, async (req, res) => {
    const { viewerId, authorId } = getAuthorIds(req);
    sendResult(req, res, await setFollowing(viewerId, authorId, true));
});

authorRouter.delete("/:id/follow", requireTrustedOrigin, async (req, res) => {
    const { viewerId, authorId } = getAuthorIds(req);
    sendResult(req, res, await setFollowing(viewerId, authorId, false));
});

for (const list of ["followers", "following"] as const) {
    authorRouter.get(`/:id/${list}`, async (req, res) => {
        const { viewerId, authorId } = getAuthorIds(req);
        const input = parsePostPageInput(req.query);
        sendResult(req, res, await listConnections(viewerId, authorId, list, input));
    });
}
