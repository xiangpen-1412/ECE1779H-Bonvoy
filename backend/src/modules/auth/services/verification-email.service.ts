import { httpConfig } from "../../../config/http.js";
import { sendEmail } from "../../../lib/mailer.js";

type SendVerificationEmailInput = {
    email: string;
    token: string;
    expiresAt: Date;
};

export async function sendVerificationEmail(
    input: SendVerificationEmailInput,
): Promise<{ messageId: string }> {
    if (
        !Number.isFinite(input.expiresAt.getTime()) ||
        input.expiresAt.getTime() <= Date.now()
    ) {
        throw new Error("Verification token expiry must be in the future.");
    }
    
    if (!input.token) {
        throw new Error("Verification token is required.");
    }
    
    const verificationUrl = new URL(
        "/api/auth/verify-email",
        httpConfig.frontendOrigin,
    );
    
    if (
        verificationUrl.protocol !== "http:" &&
        verificationUrl.protocol !== "https:"
    ) {
        throw new Error("Frontend origin must use HTTP or HTTPS.");
    }
    
    verificationUrl.searchParams.set("token", input.token);
    
    return sendEmail({
        to: input.email,
        subject: "Verify your Bonvoy email address",
        text: [
            "Welcome to Bonvoy!",
            "",
            "Open this link to verify your email address. You can then sign in to Bonvoy:",
            "",
            verificationUrl.toString(),
            "",
            `This link expires at ${input.expiresAt.toUTCString()}.`,
            "",
            "If you did not create this account, you can ignore this email.",
            "",
            "The Bonvoy Development Team",
        ].join("\n"),
    });
}
