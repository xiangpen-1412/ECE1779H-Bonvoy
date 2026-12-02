import type { Socket } from "node:net";
import { TLSSocket } from "node:tls";

import {
    parseRegisterInput,
    parseVerifyEmailInput,
    verifyEmailSchema,
    parseAuthEmailInput,
    parseResetPasswordInput,
} from "./schemas/auth.schema.js";
import { register } from "./services/registration.service.js";
import {
    verifyEmail,
    resendVerificationEmail,
} from "./services/email-verification.service.js";
import {
    registrationRateLimiter,
    verificationResendRateLimiter,
    emailVerificationRateLimiter,
    passwordResetRateLimiter,
    passwordResetRequestRateLimiter,
} from "../../middleware/registration-rate-limit.js";
import { Router, type ErrorRequestHandler, type NextFunction, type Request, type Response } from "express";

import { ResultBodyFactory } from "../../common/response/result-body-factory.js";

import { loginRateLimiter } from "../../middleware/login-rate-limit.js";
import { requireJsonBody } from "../../middleware/request-basic-guard.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";

import { parseLoginInput } from "./schemas/auth.schema.js";
import { login } from "./services/login.service.js";
import {
    clearRefreshCookie,
    getRefreshCookie,
    setRefreshCookie,
} from "./http/refresh-cookie.js";
import {requireAuth} from "../../middleware/authentication.js";
import {getMe} from "./services/me.service.js";
import cookieParser from "cookie-parser";

import { refreshRateLimiter } from "../../middleware/refresh-rate-limit.js";
import { refreshSession } from "./services/refresh.service.js";
import {AppError} from "../../common/errors/app-error.js";
import { logoutSession } from "./services/logout.service.js";
import {
    deliverPasswordResetEmail,
    passwordResetOrigin,
    preparePasswordResetEmail,
    requirePasswordResetOrigin,
    resetPassword,
} from "./services/password-reset.service.js";

export const authRouter = Router();

authRouter.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
})

authRouter.use(cookieParser());

function usesTls(socket: Socket) {
    return socket instanceof TLSSocket && socket.encrypted === true;
}

authRouter.post(
    "/login",
    loginRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const input = parseLoginInput(req.body);

        const loginResult = await login(input);
        res.locals.metricsUserId = loginResult.data.user.id;

        setRefreshCookie(res, loginResult.refreshToken, loginResult.refreshTokenExpiresAt, loginResult.rememberMe);

        const body = ResultBodyFactory.ok(loginResult.data, "Logged in successfully.");

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    }
);

authRouter.get("/me", requireAuth, async (req, res) => {
    const identity = req.auth;

    if (!identity) {
        throw new AppError({
            statusCode: 401,
            code: "AUTH_TOKEN_MISSING",
            message: "Authentication is required.",
        });
    }

    const result = await getMe(identity);

    const body = ResultBodyFactory.ok(result);

    body.path = `${req.baseUrl}${req.path}`;
    body.method = req.method;

    if (typeof res.locals.requestId === "string") {
        body.requestId = res.locals.requestId;
    }

    res.status(200).json(body);
})

authRouter.post("/token/refresh", refreshRateLimiter, requireTrustedOrigin, async (req, res) => {
    try {
        const refreshToken = getRefreshCookie(req);

        if (!refreshToken) {
            throw new AppError({
                statusCode: 401,
                code: "AUTH_REFRESH_TOKEN_INVALID",
                message: "A valid refresh cookie is required.",
            });
        }

        const result = await refreshSession(refreshToken);
        res.locals.metricsUserId = result.userId;

        setRefreshCookie(
            res,
            result.refreshToken,
            result.refreshTokenExpiresAt,
            result.rememberMe,
        );

        const body = ResultBodyFactory.ok(
            result.data,
            "Access token refreshed.",
        );

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    } catch (error) {
        if (
            error instanceof AppError &&
            (
                error.statusCode === 401 ||
                error.statusCode === 403
            )
        ) {
            clearRefreshCookie(res);
        }

        throw error;
    }
})

authRouter.post(
    "/logout",
    requireTrustedOrigin,
    async (req, res) => {
        const refreshToken = getRefreshCookie(req);

        await logoutSession(refreshToken);

        clearRefreshCookie(res);

        const body = ResultBodyFactory.ok(
            {
                result: "LOGGED_OUT",
            },
            "Logged out successfully.",
        );

        body.path = `${req.baseUrl}${req.path}`;
        body.method = req.method;

        if (typeof res.locals.requestId === "string") {
            body.requestId = res.locals.requestId;
        }

        res.status(200).json(body);
    },
);

authRouter.post(
    "/register",
    registrationRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const result = await register(parseRegisterInput(req.body));

        const body = ResultBodyFactory.created(result);

        body.path = req.baseUrl + req.path;
        body.method = req.method;

        body.requestId = res.locals.requestId;

        res.status(201).json(body);
    },
);

// HEAD, previews and prefetches must not consume a link or spend its attempt budget.
authRouter.head("/verify-email", (_req, res) => {
    res.set("Referrer-Policy", "no-referrer").status(204).end();
});

const verificationLinkFailure: ErrorRequestHandler = (error, _req, res, _next) => {
    const location = error instanceof AppError && error.code === "AUTH_EMAIL_VERIFICATION_INVALID"
        ? "/verify-email/invalid"
        : `/verify-email#token=${res.locals.verificationToken}`;
    res.location(location).status(303).end();
};

authRouter.get(
    "/verify-email",
    (req: Request, res: Response, next: NextFunction) => {
        res.set("Referrer-Policy", "no-referrer");
        const purpose = ["Sec-Purpose", "Purpose", "X-Purpose", "X-Moz"]
            .map(header => req.get(header)).join(" ");
        const mode = req.get("Sec-Fetch-Mode");
        const destination = req.get("Sec-Fetch-Dest");
        if (/\b(?:prefetch|prerender|preview)\b/i.test(purpose) || req.get("Next-Router-Prefetch")
            || (mode && mode !== "navigate") || (destination && destination !== "document")) {
            res.status(204).end();
            return;
        }

        const input = verifyEmailSchema.safeParse({ token: req.query.token });
        if (!input.success) {
            res.location("/verify-email/invalid").status(303).end();
            return;
        }
        if (mode !== "navigate" || req.get("Sec-Fetch-User") !== "?1") {
            // Older mail clients omit Fetch Metadata. Their landing page completes the POST.
            res.location(`/verify-email#token=${input.data.token}`).status(303).end();
            return;
        }
        res.locals.verificationToken = input.data.token;
        next();
    },
    emailVerificationRateLimiter,
    async (_req: Request, res: Response) => {
        await verifyEmail(res.locals.verificationToken);
        res.location("/verify-email/verified").status(303).end();
    },
    verificationLinkFailure,
);

authRouter.post(
    "/verify-email",
    emailVerificationRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const input = parseVerifyEmailInput(req.body);
        const result = await verifyEmail(input.token);

        const body = ResultBodyFactory.ok(
            result,
            "Email verified. You can now sign in.",
        );

        body.path = req.baseUrl + req.path;
        body.method = req.method;

        body.requestId = res.locals.requestId;

        res.status(200).json(body);
    },
);

authRouter.post(
    "/resend-verification",
    verificationResendRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const input = parseAuthEmailInput(req.body);
        const result = await resendVerificationEmail(input.email);

        const body = ResultBodyFactory.ok(
            result,
            "If this account needs verification, an email will be sent. Please allow 60 seconds before requesting again.",
        );

        body.path = req.baseUrl + req.path;
        body.method = req.method;

        body.requestId = res.locals.requestId;

        res.status(202).json(body);
    },
);

authRouter.get("/password-recovery-status", requireTrustedOrigin, (req, res) => {
    const body = ResultBodyFactory.ok({ available: passwordResetOrigin(usesTls(req.socket)) !== null });
    body.path = req.baseUrl + req.path;
    body.method = req.method;
    body.requestId = res.locals.requestId;
    res.status(200).json(body);
});

authRouter.post(
    "/forgot-password",
    passwordResetRequestRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        const origin = requirePasswordResetOrigin(usesTls(req.socket));
        const { email } = parseAuthEmailInput(req.body);
        const message = await preparePasswordResetEmail(email, origin);

        const body = ResultBodyFactory.ok(
            { result: "PASSWORD_RESET_REQUESTED" },
            "If an account is eligible, we'll send a password reset link.",
        );
        body.path = req.baseUrl + req.path;
        body.method = req.method;
        body.requestId = res.locals.requestId;

        res.status(202).json(body);
        if (message) void deliverPasswordResetEmail(message);
    },
);

authRouter.post(
    "/reset-password",
    passwordResetRateLimiter,
    requireTrustedOrigin,
    requireJsonBody,
    async (req, res) => {
        requirePasswordResetOrigin(usesTls(req.socket));
        await resetPassword(parseResetPasswordInput(req.body));
        clearRefreshCookie(res);

        const body = ResultBodyFactory.ok(
            { result: "PASSWORD_RESET" },
            "Password updated. Sign in with your new password.",
        );
        body.path = req.baseUrl + req.path;
        body.method = req.method;
        body.requestId = res.locals.requestId;

        res.status(200).json(body);
    },
);
