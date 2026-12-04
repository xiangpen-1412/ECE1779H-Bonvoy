import { uploadPostImages } from "../../middleware/post-image-upload.js";
import { appendPostImages, getAdditionalImageUrl } from "./services/post-gallery.service.js";
import { Router } from "express";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";

import {
    parseCommentCreateInput,
    parsePostPageInput,
    parsePostCreateInput,
    parsePostUpdateInput,
    parsePostListInput,
    parsePostParams,
} from "./schemas/post.schemas.js";
import {
    createPost,
    getPosts,
    getPost,
    updatePost,
    deletePost,
} from "./services/post.service.js";

import { getSpacesConfig } from "../../config/spaces.js";
import {
    postImageRateLimiter,
    uploadPostImage,
} from "../../middleware/post-image-upload.js";
import { parsePostImageQuery } from "./schemas/post-image.schemas.js";
import {
    requirePostImageAuthor,
    setPostImage,
    getPostImageUrl,
} from "./services/post-image.service.js";

import { getHomeFeed } from "./services/feed.service.js";
import { createComment, getComments } from "./services/comment.service.js";
import { addBookmark, removeBookmark } from "./services/bookmark.service.js";

import { addLike, getMyLike, removeLike } from "./services/like.service.js";

export const postRouter = Router();

postRouter.post(
    "/",
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const input = parsePostCreateInput(req.body);
        const result = await createPost(identity.userId, input);

        const body = ResultBodyFactory.created(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(201).json(body);
    },
);

postRouter.get("/", async (req, res) => {
    const input = parsePostListInput(req.query);
    const identity = req.auth;
    if (!identity) {
        throw new AppError({ statusCode: 401, code: "AUTH_TOKEN_MISSING", message: "Authentication is required." });
    }

    const hasFilters = input.q || input.tag || input.authorId || input.destinationId;
    const result = hasFilters
        ? await getPosts(input)
        : await getHomeFeed(identity.userId, identity.sessionId, input);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

postRouter.get("/:id", async (req, res) => {
    const params = parsePostParams(req.params);
    const result = await getPost(params.id);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

postRouter.get(
    "/:id/comments",
    async (req, res) => {
        const params = parsePostParams(req.params);
        const input = parsePostPageInput(req.query);
        const result = await getComments(params.id, input);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.post(
    "/:id/comments",
    requireTrustedOrigin,
    requireJsonBody,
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
        const input = parseCommentCreateInput(req.body);
        const result = await createComment(params.id, identity.userId, input.content);

        const body = ResultBodyFactory.created(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(201).json(body);
    },
);

postRouter.put(
    "/:id/bookmark",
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
        const result = await addBookmark(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.delete(
    "/:id/bookmark",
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
        const result = await removeBookmark(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.get(
    "/:id/like",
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
        const result = await getMyLike(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.set("Cache-Control", "private, no-store");
        res.status(200).json(body);
    },
);

postRouter.put(
    "/:id/like",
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
        const result = await addLike(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.delete(
    "/:id/like",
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
        const result = await removeLike(params.id, identity.userId);

        const body = ResultBodyFactory.ok(result);

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.patch(
    "/:id",
    requireTrustedOrigin,
    requireJsonBody,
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
        const input = parsePostUpdateInput(req.body);
        const result = await updatePost(params.id, identity.userId, input);

        const body = ResultBodyFactory.ok(result, "Post updated successfully.");

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.delete(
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
        const result = await deletePost(
            params.id,
            identity.userId,
            res.locals.requestId,
        );

        const body = ResultBodyFactory.ok(result, "Post deleted successfully.");

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.put(
    "/:id/image",
    requireTrustedOrigin,
    postImageRateLimiter,
    async (req, _res, next) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        const params = parsePostParams(req.params);

        await requirePostImageAuthor(params.id, identity.userId);
        getSpacesConfig();

        next();
    },
    uploadPostImage,
    async (req, res) => {
        const identity = req.auth;

        if (!identity) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_TOKEN_MISSING",
                message: "Authentication is required.",
            });
        }

        if (!req.file) {
            throw new AppError({
                statusCode: 400,
                code: "IMAGE_REQUIRED",
                message: "An image file is required.",
            });
        }

        const params = parsePostParams(req.params);
        const result = await setPostImage(
            params.id,
            identity.userId,
            req.file,
            res.locals.requestId,
        );

        const body = ResultBodyFactory.ok(result, "Post image saved successfully.");

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

postRouter.get("/:id/image-url", async (req, res) => {
    res.set("Cache-Control", "no-store");

    const params = parsePostParams(req.params);
    const input = parsePostImageQuery(req.query);
    const result = await getPostImageUrl(params.id, input.download);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
});

// Additive gallery endpoints; the original single-file PUT and cover URL stay unchanged.
postRouter.put("/:id/images/:uploadId", requireTrustedOrigin, postImageRateLimiter,
    async (req, _res, next) => {
        if (!req.auth) throw new AppError({ statusCode: 401, code: "AUTH_TOKEN_MISSING", message: "Authentication is required." });
        const { id } = parsePostParams({ id: req.params.id });
        parsePostParams({ id: req.params.uploadId });
        await requirePostImageAuthor(id, req.auth.userId);
        getSpacesConfig();
        next();
    }, uploadPostImages, async (req, res) => {
        const { id } = parsePostParams({ id: req.params.id });
        const { id: uploadId } = parsePostParams({ id: req.params.uploadId });
        const result = await appendPostImages(id, req.auth!.userId, uploadId, req.files as Express.Multer.File[], res.locals.requestId);
        res.json(ResultBodyFactory.ok(result));
    });

postRouter.get("/:id/images/:imageId/url", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { id } = parsePostParams({ id: req.params.id });
    const { id: imageId } = parsePostParams({ id: req.params.imageId });
    const { download } = parsePostImageQuery(req.query);
    res.json(ResultBodyFactory.ok(await getAdditionalImageUrl(id, imageId, download)));
});
