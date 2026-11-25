import nodemailer from "nodemailer";
import { z } from "zod";

import { AppError } from "../common/errors/app-error.js";

import { mailConfig } from "../config/mail.js";

const transporter = nodemailer.createTransport({
    host: mailConfig.host,
    port: mailConfig.port,
    secure: mailConfig.secure,
    
    auth: {
        user: mailConfig.user,
        pass: mailConfig.password,
    },
    
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    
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

export async function verifyMailConnection(): Promise<void> {
    await transporter.verify();
}

export async function sendEmail(
    input: EmailMessage,
): Promise<{ messageId: string }> {
    const message = emailMessageSchema.parse(input);
    
    try {
        const result = await transporter.sendMail({
            from: {
                name: mailConfig.fromName,
                address: mailConfig.user,
            },
            
            to: message.to,
            subject: message.subject,
            text: message.text,
        });
        
        if (result.accepted.length === 0) {
            throw new Error("SMTP server did not accept the recipient.");
        }
        
        return {
            messageId: result.messageId,
        };
    } catch {
        throw new AppError({
            statusCode: 503,
            code: "MAIL_DELIVERY_FAILED",
            message: "Could not send the verification email. If you just registered, your account was saved. Wait 60 seconds and request another verification email.",
        });
    }
}