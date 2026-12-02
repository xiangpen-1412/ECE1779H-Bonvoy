import nodemailer from "nodemailer";
import { z } from "zod";

import { AppError } from "../common/errors/app-error.js";

import { mailConfig } from "../config/mail.js";

const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
    disableFileAccess: true,
    disableUrlAccess: true,
});

const emailMessageSchema = z.strictObject({
    to: z.email(),
    
    subject: z.string()
    .min(1)
    .max(200)
    .refine((value) => !/[\r\n]/.test(value), {
        message: "Subject cannot contain line breaks.",
    }),
    text: z.string().min(1),
});

export type EmailMessage = z.infer<typeof emailMessageSchema>;

class GmailHttpError extends Error {
    constructor(readonly status: number) {
        super("Gmail provider request failed.");
    }
}

async function getGmailAccessToken(): Promise<string> {
    const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
            client_id: mailConfig.clientId,
            client_secret: mailConfig.clientSecret,
            refresh_token: mailConfig.refreshToken,
            grant_type: "refresh_token",
        }),
        signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) throw new GmailHttpError(response.status);
    const token = z.object({ access_token: z.string().min(1) }).parse(await response.json());
    return token.access_token;
}

export async function sendEmail(
    input: EmailMessage,
): Promise<{ messageId: string }> {
    const message = emailMessageSchema.parse(input);
    let stage = "compose";

    try {
        const email = await composer.sendMail({
            from: {
                name: mailConfig.fromName,
                address: mailConfig.user,
            },
            
            to: message.to,
            subject: message.subject,
            text: message.text,
        });
        
        stage = "oauth";
        const accessToken = await getGmailAccessToken();
        stage = "send";
        const sender = encodeURIComponent(mailConfig.user);
        const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/${sender}/messages/send`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ raw: email.message.toString("base64url") }),
            signal: AbortSignal.timeout(20_000),
        });

        if (!response.ok) throw new GmailHttpError(response.status);
        const result = z.object({ id: z.string().min(1) }).parse(await response.json());
        return { messageId: result.id };
    } catch (error) {
        console.error("Gmail delivery failed", {
            stage,
            status: error instanceof GmailHttpError ? error.status : undefined,
        });
        throw new AppError({
            statusCode: 503,
            code: "MAIL_DELIVERY_FAILED",
            message: "Could not send the verification email. If you just registered, your account was saved. Wait 60 seconds and request another verification email.",
        });
    }
}
