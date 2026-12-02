export type AuthUserStatus =
    | "ACTIVE"
    | "DISABLED"
    | "PENDING_VERIFICATION";

export type AuthUser = {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    status: AuthUserStatus;
    emailVerified: boolean;
};

export type LoginInput = {
    email: string;
    password: string;
    rememberMe: boolean;
};

export type LoginResponse = {
    accessToken: string;
    tokenType: string;
    expiresIn: number;
    expiresAt: string;
    user: AuthUser;
    session: {
        sessionId: string;
    };
};

export type RegisterInput = {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
};

export type RegisterResponse = {
    user: Pick<AuthUser, "id" | "email" | "status" | "emailVerified">;
    verificationRequired: true;
};

export type VerifyEmailResponse = { result: "EMAIL_VERIFIED" };
export type ResendVerificationResponse = { result: "VERIFICATION_EMAIL_REQUESTED" };
export type PasswordRecoveryStatusResponse = { available: boolean };
export type ForgotPasswordResponse = { result: "PASSWORD_RESET_REQUESTED" };
export type ResetPasswordResponse = { result: "PASSWORD_RESET" };

export type MeResponse = {
    user: AuthUser & {
        lastLoginAt: string | null;
        lastLoginIp: string | null;
        createdAt: string;
        updatedAt: string;
    };
    session: {
        sessionId: string;
        rememberMe: boolean;
        issuedAt: string;
        lastUsedAt: string;
        expiresAt: string;
    };
};

export type RefreshResponse = {
    accessToken: string;
    tokenType: string;
    accessTokenExpiresIn: number;
    accessTokenExpiresAt: string;
};

export type LogoutResponse = {
    result: string;
};
