import test, { after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { S3Client, ListObjectsV2Command, HeadObjectCommand } from "@aws-sdk/client-s3";

process.env.DATABASE_URL = "postgresql://unused:unused@localhost:1/unused";
const { prisma } = await import("../src/lib/prisma.js");
const { getPosts, getPost, requireExistingPost } = await import("../src/modules/post/services/post.service.js");
const { getHomeFeed } = await import("../src/modules/post/services/feed.service.js");
const { getComments } = await import("../src/modules/post/services/comment.service.js");
const { getMyLike } = await import("../src/modules/post/services/like.service.js");
const { getBookmarks } = await import("../src/modules/post/services/bookmark.service.js");
const { getPostImageUrl } = await import("../src/modules/post/services/post-image.service.js");
const { setPostSuspended } = await import("../src/modules/admin/posts.service.js");
const { setAdminUserDisabled } = await import("../src/modules/admin/users.service.js");
const { listActionRuns, listActionJobs } = await import("../src/modules/admin/actions.service.js");
const { listBackupFiles, backupDownload } = await import("../src/modules/admin/backups.service.js");
const id = "10000000-0000-4000-8000-000000000001";
const actorId = "20000000-0000-4000-8000-000000000001";
const restores: (() => void)[] = [];
function stub(target: object, key: string, implementation: unknown) {
    const record = target as Record<string, unknown>;
    const original = record[key]; record[key] = implementation;
    restores.push(() => { record[key] = original; });
}
function restore() { mock.restoreAll(); while (restores.length) restores.pop()!(); }
afterEach(restore);
after(() => prisma.$disconnect());

test("suspended post is unavailable through detail, comments, likes and image URLs", async () => {
    const calls: unknown[] = [];
    stub(prisma.post, "findUnique", async (input: { where: unknown }) => { calls.push(input.where); return null; });
    for (const read of [() => getPost(id), () => requireExistingPost(id), () => getComments(id, { page: 1, pageSize: 20 }), () => getMyLike(id, actorId), () => getPostImageUrl(id, false)]) {
        await assert.rejects(read, { code: "POST_NOT_FOUND" });
    }
    assert.equal(calls.length, 5);
    for (const where of calls) assert.deepEqual(where, { id, suspendedAt: null });
});

test("search and saved lists exclude suspended posts in both rows and totals", async () => {
    const conditions: unknown[] = [];
    stub(prisma, "$transaction", async (queries: Promise<unknown>[]) => Promise.all(queries));
    for (const model of [prisma.post, prisma.bookmark]) {
        stub(model, "findMany", async (input: { where: unknown }) => { conditions.push(input.where); return []; });
        stub(model, "count", async (input: { where: unknown }) => { conditions.push(input.where); return 0; });
    }
    await getPosts({ page: 1, pageSize: 20 });
    await getBookmarks(actorId, { page: 1, pageSize: 20 });
    assert.deepEqual(conditions, [{ suspendedAt: null }, { suspendedAt: null }, { userId: actorId, post: { suspendedAt: null } }, { userId: actorId, post: { suspendedAt: null } }]);
});

test("recommendation feed filters suspended evidence and ranked posts", async () => {
    const tx = { $queryRaw: async (strings: TemplateStringsArray) => {
        const sql = strings.join("?");
        assert.equal((sql.match(/WHERE p\.suspended_at IS NULL/g) ?? []).length, 2);
        return [];
    }, post: { findMany: async () => [], count: async (input: unknown) => { assert.deepEqual(input, { where: { suspendedAt: null } }); return 0; } } };
    stub(prisma, "$transaction", async (fn: (tx: unknown) => unknown) => fn(tx));
    assert.deepEqual((await getHomeFeed(actorId, "session", { page: 1, pageSize: 20 })).items, []);
});

test("suspend/restore is idempotent and records only actual state changes atomically", async () => {
    let suspendedAt: Date | null = null;
    const audits: Record<string, unknown>[] = [];
    const tx = { $queryRaw: async () => [{ suspendedAt }], post: {
        update: async ({ data }: { data: { suspendedAt: Date | null } }) => { suspendedAt = data.suspendedAt; },
        findUniqueOrThrow: async () => ({ id, suspendedAt }),
    }, adminAuditLog: { create: async ({ data }: { data: Record<string, unknown> }) => { audits.push(data); } } };
    stub(prisma, "$transaction", async (fn: (tx: unknown) => unknown) => fn(tx));
    await setPostSuspended(id, true, actorId, "Spam");
    await setPostSuspended(id, true, actorId, "Duplicate request");
    assert.ok(suspendedAt);
    await setPostSuspended(id, false, actorId, "Reviewed");
    assert.equal(suspendedAt, null);
    assert.deepEqual(audits.map(row => [row.action, row.actorId, row.reason]), [["POST_SUSPENDED", actorId, "Spam"], ["POST_RESTORED", actorId, "Reviewed"]]);
});

test("missing posts cannot be moderated and administrator accounts remain protected", async () => {
    stub(prisma, "$transaction", async (fn: (tx: unknown) => unknown) => fn({ $queryRaw: async () => [] }));
    await assert.rejects(setPostSuspended(id, true, actorId, "Spam"), { code: "POST_NOT_FOUND" });
    restore();
    stub(prisma, "$transaction", async (fn: (tx: unknown) => unknown) => fn({ $queryRaw: async () => [{ roleName: "administrator", status: "ACTIVE", emailVerified: true }] }));
    await assert.rejects(setAdminUserDisabled(id, true, actorId, "Test"), { code: "ADMIN_ACCOUNT_PROTECTED" });
});

test("Actions preserves pagination, filters and job failures; token stays server-side", async () => {
    process.env.ADMIN_GITHUB_REPOSITORY = "test/repo";
    process.env.ADMIN_GITHUB_TOKEN = "test-secret";
    let calls = 0;
    mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
        calls++;
        assert.equal((options.headers as Record<string, string>).Authorization, "Bearer test-secret");
        if (url.includes("/jobs?")) return Response.json({ total_count: 1, jobs: [{ id: 2, name: "Deploy", status: "completed", conclusion: "failure", started_at: null, completed_at: null, steps: [{ number: 1, name: "Build", status: "completed", conclusion: "failure" }] }] });
        const params = new URL(url).searchParams;
        assert.equal(params.get("page"), "2"); assert.equal(params.get("branch"), "feature/admin");
        assert.equal(params.get("status"), "failure");
        return Response.json({ total_count: 1200, workflow_runs: [] });
    });
    const runs = await listActionRuns(2, "failure", "feature/admin");
    assert.equal(runs.accessibleTotal, 1000);
    await listActionRuns(2, "failure", "feature/admin");
    assert.equal(calls, 1);
    const jobs = await listActionJobs("12", 1);
    assert.equal(jobs.items[0].steps[0].conclusion, "failure");
    assert.ok(!JSON.stringify([runs, jobs]).includes("test-secret"));
});

test("GitHub failures produce an explicit unavailable state, not empty history", async () => {
    process.env.ADMIN_GITHUB_REPOSITORY = "test/inaccessible";
    mock.method(globalThis, "fetch", async () => new Response("", { status: 403 }));
    await assert.rejects(listActionRuns(1, "", ""), { code: "GITHUB_UNAVAILABLE" });
});

function configureBackup() {
    Object.assign(process.env, { BACKUP_SPACES_ENDPOINT: "https://tor1.digitaloceanspaces.com", BACKUP_SPACES_BUCKET: "test-backups", BACKUP_SPACES_ACCESS_KEY_ID: "test", BACKUP_SPACES_SECRET_ACCESS_KEY: "test" });
}
test("backup list only exposes the actual retained weekday files", async () => {
    configureBackup();
    mock.method(S3Client.prototype, "send", async command => {
        assert.ok(command instanceof ListObjectsV2Command);
        assert.equal(command.input.Prefix, "postgres-backups/bonvoy-");
        return { Contents: [{ Key: "postgres-backups/bonvoy-1.dump", Size: 42, ETag: '"abc"', LastModified: new Date("2026-12-01") }, { Key: "postgres-backups/bonvoy-secret.txt" }] };
    });
    const files = await listBackupFiles();
    assert.equal(files.items.length, 1); assert.equal(files.items[0].name, "bonvoy-1.dump");
});

test("backup download rejects path traversal, missing objects and overwritten snapshots", async () => {
    configureBackup();
    await assert.rejects(backupDownload("../private", "etag"), { code: "INVALID_BACKUP" });
    mock.method(S3Client.prototype, "send", async command => { assert.ok(command instanceof HeadObjectCommand); return { ETag: "new" }; });
    await assert.rejects(backupDownload("bonvoy-1.dump", "old"), { code: "BACKUP_CHANGED" });
    restore();
    mock.method(S3Client.prototype, "send", async () => { throw { $metadata: { httpStatusCode: 404 } }; });
    await assert.rejects(backupDownload("bonvoy-1.dump", "old"), { code: "BACKUP_NOT_FOUND" });
});

test("backup download uses a short-lived private attachment URL", async () => {
    configureBackup();
    mock.method(S3Client.prototype, "send", async () => ({ ETag: "current" }));
    const result = await backupDownload("bonvoy-2.dump", "current");
    const url = new URL(result.url);
    assert.equal(url.searchParams.get("X-Amz-Expires"), "60");
    assert.equal(url.searchParams.get("response-content-disposition"), 'attachment; filename="bonvoy-2.dump"');
});

test("HTTP errors preserve safe integration messages and mask unexpected failures", async () => {
    const { errorHandler } = await import("../src/middleware/error-handler.js");
    const { AppError } = await import("../src/common/errors/app-error.js");
    for (const code of ["GITHUB_NOT_CONFIGURED", "GITHUB_UNAVAILABLE", "BACKUPS_NOT_CONFIGURED", "BACKUPS_UNAVAILABLE"]) {
        let status = 0;
        let body: { code: string; message: string } | undefined;
        const response = { headersSent: false, locals: {}, status(value: number) { status = value; return this; }, json(value: typeof body) { body = value; } };
        errorHandler(new AppError({ statusCode: 503, code, message: "Integration unavailable" }), { path: "/api/admin/test", method: "GET" } as never, response as never, () => {});
        assert.equal(status, 503);
        assert.equal(body?.code, code);
        assert.equal(body?.message, "Integration unavailable");
    }
    let body: { code: string; message: string } | undefined;
    const response = { headersSent: false, locals: {}, status() { return this; }, json(value: typeof body) { body = value; } };
    errorHandler(new Error("sensitive internal detail"), { path: "/test", method: "GET" } as never, response as never, () => {});
    assert.equal(body?.code, "INTERNAL_SERVER_ERROR");
    assert.ok(!body?.message.includes("sensitive"));
});
