import { z } from "zod";

const mailEnvSchema = z.object({
    GMAIL_USER: z.email(),
    GMAIL_CLIENT_ID: z.string().min(1),
    GMAIL_CLIENT_SECRET: z.string().min(1),
    GMAIL_REFRESH_TOKEN: z.string().min(1),
    MAIL_FROM_NAME: z.string()
    .trim()
    .min(1)
    .max(100)
    .default("Bonvoy"),
});

export const mailEnv = mailEnvSchema.safeParse(process.env);

if (!mailEnv.success) throw new Error("Invalid mail environment variables.");

export const mailConfig = {
    user: mailEnv.data.GMAIL_USER,
    clientId: mailEnv.data.GMAIL_CLIENT_ID,
    clientSecret: mailEnv.data.GMAIL_CLIENT_SECRET,
    refreshToken: mailEnv.data.GMAIL_REFRESH_TOKEN,
    fromName: mailEnv.data.MAIL_FROM_NAME,
};
