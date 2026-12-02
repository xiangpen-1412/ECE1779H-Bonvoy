import { z } from "zod";

import { AppError } from "../../common/errors/app-error.js";
import type { AuthUserStatus, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { getImageObjectUrl } from "../../lib/spaces.js";

const pageSize = 20;

function accountNotFound() {
    return new AppError({ statusCode: 404, code: "USER_NOT_FOUND", message: "Account not found." });
}

export async function listAdminUsers(query: string, page: number) {
    const where: Prisma.AuthUserWhereInput = {};
    if (z.uuid().safeParse(query).success) {
        where.id = query;
    } else if (query) {
        where.AND = query.split(/\s+/).map(word => {
            const match = { contains: word.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
            return { OR: [
                { email: match },
                { userProfiles: { firstName: match } },
                { userProfiles: { lastName: match } },
            ] };
        });
    }

    const [total, users] = await prisma.$transaction([
        prisma.authUser.count({ where }),
        prisma.authUser.findMany({
            where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip: (page - 1) * pageSize, take: pageSize,
            select: {
                id: true, email: true, status: true, roleName: true, createdAt: true,
                userProfiles: { select: { firstName: true, lastName: true } },
                _count: { select: { posts: true } },
            },
        }),
    ]);
    const items = users.map(({ roleName, userProfiles, _count, ...user }) => ({
        ...user,
        firstName: userProfiles?.firstName ?? null, lastName: userProfiles?.lastName ?? null,
        isAdministrator: roleName === "administrator", postCount: _count.posts,
    }));
    return { items, page, pageSize, total };
}

export async function listAdminUserPosts(id: string, page: number) {
    const user = await prisma.authUser.findUnique({
        where: { id },
        select: {
            _count: { select: { posts: true } },
            posts: {
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                skip: (page - 1) * pageSize, take: pageSize,
                select: {
                    id: true, title: true, content: true, tags: true, createdAt: true,
                    suspendedAt: true, suspensionReason: true,
                    destination: { select: { name: true } }, imageKey: true, imageMimeType: true,
                },
            },
        },
    });
    if (!user) throw accountNotFound();

    const items = await Promise.all(user.posts.map(async ({ imageKey, imageMimeType, destination, ...post }) => {
        let imageUrl: string | null = null;
        if (imageKey && imageMimeType) {
            const link = await getImageObjectUrl(imageKey, imageMimeType, `post-${post.id}`, false)
                .catch(() => null);
            imageUrl = link?.url ?? null;
        }
        return { ...post, destinationName: destination?.name ?? null, imageUrl };
    }));
    return { items, page, pageSize, total: user._count.posts };
}

export async function setAdminUserDisabled(id: string, disabled: boolean, actorId: string, reason: string) {
    return prisma.$transaction(async tx => {
        // Serialize changes with login and email verification on this account.
        const [user] = await tx.$queryRaw<{
            roleName: string | null; status: AuthUserStatus; emailVerified: boolean;
        }[]>`
            SELECT role_name AS "roleName", status::text, email_verified AS "emailVerified"
            FROM auth_users WHERE id = ${id}::uuid FOR UPDATE
        `;
        if (!user) throw accountNotFound();
        if (user.roleName === "administrator") {
            throw new AppError({
                statusCode: 403, code: "ADMIN_ACCOUNT_PROTECTED", message: "Administrator accounts are protected.",
            });
        }

        let status: AuthUserStatus = "DISABLED";
        if (!disabled) status = user.emailVerified ? "ACTIVE" : "PENDING_VERIFICATION";
        if (user.status !== status) {
            await tx.authUser.update({ where: { id }, data: { status }, select: { id: true } });
            await tx.adminAuditLog.create({ data: {
                actorId, targetId: id, targetType: "user", action: disabled ? "USER_SUSPENDED" : "USER_RESTORED", reason,
            } });
        }
        if (disabled) {
            await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        return { id, status };
    });
}
