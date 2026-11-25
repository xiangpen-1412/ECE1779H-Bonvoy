import { z } from "zod";

const mailEnvSchema = z.object({
    GMAIL_USER: z.email(),
    GMAIL_APP_PASSWORD: z.string()
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(z.string().length(16)),
    MAIL_FROM_NAME: z.string()
    .trim()
    .min(1)
    .max(100)
    .default("Bonvoy"),
});

export const mailEnv = mailEnvSchema.safeParse(process.env);

if (!mailEnv.success) throw new Error("Invalid mail environment variables.");

export const mailConfig = {
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    
    user: mailEnv.data.GMAIL_USER,
    password: mailEnv.data.GMAIL_APP_PASSWORD,
    fromName: mailEnv.data.MAIL_FROM_NAME,
};

