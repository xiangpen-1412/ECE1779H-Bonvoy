import { S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";

const configSchema = z.object({
    BACKUP_SPACES_ENDPOINT: z.url().refine(value => {
        const url = new URL(value);
        return url.protocol === "https:" && url.hostname.endsWith(".digitaloceanspaces.com") &&
            !url.username && !url.password && !url.search && !url.hash && url.pathname === "/";
    }),
    BACKUP_SPACES_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
    BACKUP_SPACES_REGION: z.string().default("us-east-1"),
    BACKUP_SPACES_ACCESS_KEY_ID: z.string().min(1), BACKUP_SPACES_SECRET_ACCESS_KEY: z.string().min(1),
});
export const backupFilename = z.string().regex(/^bonvoy-[1-7]\.dump$/);
function storage() {
    const result = configSchema.safeParse(process.env);
    if (!result.success) throw new AppError({ statusCode: 503, code: "BACKUPS_NOT_CONFIGURED", message: "Backup file access is not configured on this server." });
    const config = result.data;
    return { bucket: config.BACKUP_SPACES_BUCKET, client: new S3Client({
        endpoint: config.BACKUP_SPACES_ENDPOINT, region: config.BACKUP_SPACES_REGION,
        credentials: { accessKeyId: config.BACKUP_SPACES_ACCESS_KEY_ID, secretAccessKey: config.BACKUP_SPACES_SECRET_ACCESS_KEY },
        maxAttempts: 2,
    }) };
}
function unavailable() {
    return new AppError({ statusCode: 503, code: "BACKUPS_UNAVAILABLE", message: "Backup storage is unavailable. Check the server's backup storage access." });
}
export async function listBackupFiles() {
    const { client, bucket } = storage();
    try {
        // Existing CronJob maintains exactly seven weekday keys. Ignore unrelated bucket objects.
        const result = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "postgres-backups/bonvoy-", MaxKeys: 1000 }), { abortSignal: AbortSignal.timeout(8000) });
        const items = (result.Contents ?? []).filter(item => item.Key && backupFilename.safeParse(item.Key.slice("postgres-backups/".length)).success)
            .map(item => ({ name: item.Key!.split("/").pop()!, size: item.Size ?? 0,
                modifiedAt: item.LastModified?.toISOString() ?? null, etag: item.ETag ?? null }))
            .sort((a, b) => (b.modifiedAt ?? "").localeCompare(a.modifiedAt ?? ""));
        return { location: `s3://${bucket}/postgres-backups/`, items, checkedAt: new Date().toISOString() };
    } catch { throw unavailable(); } finally { client.destroy(); }
}
export async function backupDownload(name: string, expectedEtag: string) {
    if (!backupFilename.safeParse(name).success) throw new AppError({ statusCode: 400, code: "INVALID_BACKUP", message: "Invalid backup file." });
    const { client, bucket } = storage();
    const key = `postgres-backups/${name}`;
    try {
        const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(8000) });
        if (head.ETag !== expectedEtag) throw new AppError({ statusCode: 409, code: "BACKUP_CHANGED", message: "This weekday backup was replaced. Refresh the file list before downloading." });
        const expiresIn = 60;
        const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key,
            ResponseContentType: "application/octet-stream", ResponseContentDisposition: `attachment; filename="${name}"`,
        }), { expiresIn });
        return { url, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString() };
    } catch (error) {
        if (error instanceof AppError) throw error;
        if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
            throw new AppError({ statusCode: 404, code: "BACKUP_NOT_FOUND", message: "This backup file is no longer available. Refresh the file list." });
        throw unavailable();
    } finally { client.destroy(); }
}
