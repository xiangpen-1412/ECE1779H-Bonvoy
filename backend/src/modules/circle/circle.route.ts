import { Router, type Request, type Response } from "express";
import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import { ResultBodyFactory } from "../../common/response/result-body-factory.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import {
    acceptFriendRequest,
    deleteFriendship,
    getFriendship,
    listFriendships,
    searchTravelers,
    sendFriendRequest,
} from "./services/friendship.service.js";
import {
    addGroupMember,
    createTravelGroup,
    deleteTravelGroup,
    listTravelGroups,
    removeGroupMember,
} from "./services/travel-group.service.js";

export const circleRouter = Router();

const idSchema = z.uuid().transform(id => id.toLowerCase());
const friendParams = z.strictObject({ userId: idSchema });
const groupParams = z.strictObject({ groupId: idSchema });
const memberParams = z.strictObject({ groupId: idSchema, userId: idSchema });
const searchParams = z.strictObject({
    q: z.string().trim().max(100).default(""),
    page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(100_000)).default(1),
});
const groupInput = z.strictObject({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(280).optional(),
});

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
    const result = schema.safeParse(input);
    if (!result.success) {
        throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Request parameters are invalid.",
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

circleRouter.get("/people", async (req, res) => {
    const { q, page } = parse(searchParams, req.query);
    sendResult(req, res, await searchTravelers(viewer(req), q, page));
});

circleRouter.get("/friends", async (req, res) => {
    sendResult(req, res, await listFriendships(viewer(req)));
});

circleRouter.get("/friends/:userId", async (req, res) => {
    const { userId } = parse(friendParams, req.params);
    sendResult(req, res, await getFriendship(viewer(req), userId));
});

circleRouter.put("/friends/:userId/request", requireTrustedOrigin, async (req, res) => {
    const { userId } = parse(friendParams, req.params);
    sendResult(req, res, await sendFriendRequest(viewer(req), userId));
});

circleRouter.put("/friends/:userId/accept", requireTrustedOrigin, async (req, res) => {
    const { userId } = parse(friendParams, req.params);
    sendResult(req, res, await acceptFriendRequest(viewer(req), userId));
});

circleRouter.delete("/friends/:userId/request", requireTrustedOrigin, async (req, res) => {
    const { userId } = parse(friendParams, req.params);
    sendResult(req, res, await deleteFriendship(viewer(req), userId, true));
});

circleRouter.delete("/friends/:userId", requireTrustedOrigin, async (req, res) => {
    const { userId } = parse(friendParams, req.params);
    sendResult(req, res, await deleteFriendship(viewer(req), userId, false));
});

circleRouter.get("/groups", async (req, res) => {
    sendResult(req, res, await listTravelGroups(viewer(req)));
});

circleRouter.post("/groups", requireTrustedOrigin, requireJsonBody, async (req, res) => {
    const input = parse(groupInput, req.body);
    sendResult(req, res, await createTravelGroup(viewer(req), input), 201);
});

circleRouter.delete("/groups/:groupId", requireTrustedOrigin, async (req, res) => {
    const { groupId } = parse(groupParams, req.params);
    sendResult(req, res, await deleteTravelGroup(viewer(req), groupId));
});

circleRouter.put("/groups/:groupId/members/:userId", requireTrustedOrigin, async (req, res) => {
    const { groupId, userId } = parse(memberParams, req.params);
    sendResult(req, res, await addGroupMember(viewer(req), groupId, userId));
});

circleRouter.delete("/groups/:groupId/members/:userId", requireTrustedOrigin, async (req, res) => {
    const { groupId, userId } = parse(memberParams, req.params);
    sendResult(req, res, await removeGroupMember(viewer(req), groupId, userId));
});
