import { request } from "@/lib/request/request";
import type {
    ForgotPasswordResponse,
    LoginInput,
    LoginResponse,
    LogoutResponse,
    MeResponse,
    RegisterInput,
    RegisterResponse,
    ResendVerificationResponse,
    ResetPasswordResponse,
    VerifyEmailResponse,
} from "./auth-type";

const AUTH_ENDPOINTS = {
    login: "/api/auth/login",
    logout: "/api/auth/logout",
    me: "/api/auth/me",
    register: "/api/auth/register",
    verifyEmail: "/api/auth/verify-email",
    resendVerification: "/api/auth/resend-verification",
    forgotPassword: "/api/auth/forgot-password",
    resetPassword: "/api/auth/reset-password",
} as const;

const publicPost = {
    method: "POST",
    auth: false,
    cache: "no-store",
    skipAuthRefresh: true,
} as const;

export const authApi = {
    login: (input: LoginInput) => {
        return request<LoginResponse>(AUTH_ENDPOINTS.login, { ...publicPost, body: input });
    },
    register: (input: RegisterInput) => {
        return request<RegisterResponse>(AUTH_ENDPOINTS.register, { ...publicPost, body: input });
    },
    verifyEmail: (token: string) => {
        return request<VerifyEmailResponse>(AUTH_ENDPOINTS.verifyEmail, { ...publicPost, body: { token } });
    },
    resendVerification: (email: string) => {
        return request<ResendVerificationResponse>(AUTH_ENDPOINTS.resendVerification, {
            ...publicPost,
            body: { email },
        });
    },
    forgotPassword: (email: string) => {
        return request<ForgotPasswordResponse>(AUTH_ENDPOINTS.forgotPassword, {
            ...publicPost,
            body: { email },
        });
    },
    resetPassword: (token: string, password: string) => {
        return request<ResetPasswordResponse>(AUTH_ENDPOINTS.resetPassword, {
            ...publicPost,
            body: { token, password },
        });
    },
    me: (): Promise<MeResponse> => {
        return request<MeResponse>(AUTH_ENDPOINTS.me, { cache: "no-store" });
    },
    logout: (): Promise<LogoutResponse> => {
        return request<LogoutResponse>(AUTH_ENDPOINTS.logout, publicPost);
    },
};
