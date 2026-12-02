import express from "express";
import cors from "cors";
import helmet from "helmet";

import { AppError } from "./common/errors/app-error.js";
import { requireAuth } from "./middleware/authentication.js";
import { errorHandler } from "./middleware/error-handler.js";
import { requestBasicGuard } from "./middleware/request-basic-guard.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import {httpConfig} from "./config/http.js";
import {authRouter} from "./modules/auth/auth.routes.js";
import { adminRouter } from "./modules/admin/admin.route.js";
import { mountMonitoredRouter, recordApiRequest } from "./modules/admin/requests.service.js";
import { authorRouter } from "./modules/user/author.route.js";
import { circleRouter } from "./modules/circle/circle.route.js";
import {userRouter} from "./modules/user/user.route.js";
import { destinationRouter } from "./modules/destination/destination.route.js";
import { commentRouter } from "./modules/post/comment.route.js";
import { messageRouter } from "./modules/message/message.route.js";
import { placeRouter } from "./modules/place/place.route.js";
import { postRouter } from "./modules/post/post.route.js";
import { comparisonRouter } from "./modules/taste/comparison.route.js";
import { tasteRouter } from "./modules/taste/taste.route.js";

const frontendOrigin = process.env.FRONTEND_ORIGIN;

if (!frontendOrigin) {
    throw new Error("FRONTEND_ORIGIN is not defined.");
}

export const app = express();

app.use(requestIdMiddleware);
app.use("/api", recordApiRequest);

app.use(helmet());

app.use(cors({
    origin: httpConfig.frontendOrigin,
    credentials: true,
    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
    ],
    exposedHeaders: [
        "X-Request-Id",
        "Retry-After",
        "RateLimit",
        "RateLimit-Policy",
    ],
}));

app.use(requestBasicGuard);

app.use(express.json({
    limit: "100kb",
    strict: true,
}));

app.get("/health", (_req, res) => {
    res.json({
        status: "ok",
    });
});

mountMonitoredRouter(app, "/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api", requireAuth, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
});

mountMonitoredRouter(app, "/api/user", userRouter);
mountMonitoredRouter(app, "/api/user", authorRouter);
mountMonitoredRouter(app, "/api/destinations", destinationRouter);
mountMonitoredRouter(app, "/api/places", placeRouter);
mountMonitoredRouter(app, "/api/posts", postRouter);
mountMonitoredRouter(app, "/api/comments", commentRouter);
mountMonitoredRouter(app, "/api/circles", circleRouter);
mountMonitoredRouter(app, "/api/conversations", messageRouter);
mountMonitoredRouter(app, "/api/taste/comparisons", comparisonRouter);
mountMonitoredRouter(app, "/api/taste", tasteRouter);

app.use("/api", (_req, _res, next) => {
    next(new AppError({
        statusCode: 404,
        code: "API_NOT_FOUND",
        message: "API endpoint does not exist.",
    }));
});

app.use(errorHandler);
