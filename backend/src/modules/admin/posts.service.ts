import { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { getImageObjectUrl } from "../../lib/spaces.js";

export async function adminSummary() {
    const [users, suspendedUsers, posts, suspendedPosts] = await prisma.$transaction([
        prisma.authUser.count(), prisma.authUser.count({ where: { status: "DISABLED" } }),
        prisma.post.count(), prisma.post.count({ where: { suspendedAt: { not: null } } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { users, suspendedUsers, posts, publishedPosts: posts - suspendedPosts, suspendedPosts };
}

export async function listAdminPosts(q: string, status: "all" | "published" | "suspended", page: number) {
    const where: Prisma.PostWhereInput = {};
    if (status !== "all") where.suspendedAt = status === "published" ? null : { not: null };
    if (q) {
        const match = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
        where.OR = [{ title: match }, { author: { email: match } }];
        if (z.uuid().safeParse(q).success) where.OR.push({ id: q }, { authorId: q });
    }
    const pageSize = 20;
    const [total, posts] = await prisma.$transaction([
        prisma.post.count({ where }),
        prisma.post.findMany({ where, skip: (page - 1) * pageSize, take: pageSize,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: { id: true, title: true, content: true, tags: true, createdAt: true,
                suspendedAt: true, suspensionReason: true, imageKey: true, imageMimeType: true,
                author: { select: { id: true, email: true } }, destination: { select: { name: true } },
            },
        }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = await Promise.all(posts.map(async ({ imageKey, imageMimeType, destination, ...post }) => ({
        ...post, destinationName: destination?.name ?? null,
        imageUrl: imageKey && imageMimeType
            ? (await getImageObjectUrl(imageKey, imageMimeType, `post-${post.id}`, false).catch(() => null))?.url ?? null : null,
    })));
    return { items, total, page, pageSize };
}

export async function setPostSuspended(id: string, suspended: boolean, actorId: string, reason: string) {
    return prisma.$transaction(async tx => {
        const [post] = await tx.$queryRaw<{ suspendedAt: Date | null }[]>`
            SELECT suspended_at AS "suspendedAt" FROM posts WHERE id = ${id}::uuid FOR UPDATE
        `;
        if (!post) throw new AppError({ statusCode: 404, code: "POST_NOT_FOUND", message: "Post not found." });
        if (Boolean(post.suspendedAt) !== suspended) {
            await tx.post.update({ where: { id }, data: {
                suspendedAt: suspended ? new Date() : null,
                suspendedBy: suspended ? actorId : null, suspensionReason: suspended ? reason : null,
            } });
            await tx.adminAuditLog.create({ data: { actorId, targetId: id, targetType: "post",
                action: suspended ? "POST_SUSPENDED" : "POST_RESTORED", reason } });
        }
        return tx.post.findUniqueOrThrow({ where: { id }, select: { id: true, suspendedAt: true, suspensionReason: true } });
    });
}

export async function listAuditLog(page: number) {
    const pageSize = 30;
    const [items, total] = await prisma.$transaction([
        prisma.adminAuditLog.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
        prisma.adminAuditLog.count(),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const actors = await prisma.authUser.findMany({ where: { id: { in: [...new Set(items.map(item => item.actorId))] } }, select: { id: true, email: true } });
    const emails = new Map(actors.map(actor => [actor.id, actor.email]));
    return { items: items.map(item => ({ ...item, actorEmail: emails.get(item.actorId) ?? null })), total, page, pageSize };
}
