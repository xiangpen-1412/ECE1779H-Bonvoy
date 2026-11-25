import { Router } from "express";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { parsePostParams } from "./schemas/post.schemas.js";
import { deleteComment } from "./services/comment.service.js";

export const commentRouter = Router();

commentRouter.delete(
    "/:id",
    requireTrustedOrigin,
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const params = parsePostParams(req.params);
        const result = await deleteComment(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);
