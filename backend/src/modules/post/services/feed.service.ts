import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../lib/prisma.js";
import type { PostPageInput } from "../schemas/post.schemas.js";
import { postSelect, toPostListItem } from "./post.service.js";

export async function getHomeFeed(userId: string, sessionId: string, input: PostPageInput) {
    // Keep the shuffle stable across pages and access-token refreshes.
    const seed = sessionId + new Date().toISOString().slice(0, 10);
    return prisma.$transaction(async (tx) => {
        const ranked = await tx.$queryRaw<{ id: string }[]>`
            WITH reactions AS (
                SELECT post_id, 1 AS weight FROM post_likes WHERE user_id = ${userId}::uuid
                UNION ALL
                SELECT post_id, 2 AS weight FROM bookmarks WHERE user_id = ${userId}::uuid
            ), evidence AS (
                SELECT p.tags || coalesce(d.tags, '{}') AS tags, p.destination_id, r.weight
                FROM reactions r JOIN posts p ON p.id = r.post_id
                LEFT JOIN destinations d ON d.id = p.destination_id
                WHERE p.suspended_at IS NULL
                UNION ALL
                SELECT d.tags, v.destination_id, v.rating - 3
                FROM destination_visits v JOIN destinations d ON d.id = v.destination_id
                WHERE v.user_id = ${userId}::uuid AND v.rating IS NOT NULL
                UNION ALL
                SELECT interests, NULL::uuid, 3 FROM user_profiles WHERE user_id = ${userId}::uuid
            ), tag_weights AS (
                SELECT tag, sum(weight) AS weight FROM evidence
                CROSS JOIN LATERAL (SELECT DISTINCT lower(trim(t)) AS tag FROM unnest(tags) t) keys
                GROUP BY tag
            ), place_weights AS (
                SELECT destination_id, sum(weight) AS weight FROM evidence GROUP BY destination_id
            )
            SELECT p.id FROM posts p
            LEFT JOIN destinations d ON d.id = p.destination_id
            LEFT JOIN place_weights pw ON pw.destination_id = p.destination_id
            LEFT JOIN friendships friendship
                ON friendship.first_user_id = LEAST(${userId}::uuid, p.author_id)
                AND friendship.second_user_id = GREATEST(${userId}::uuid, p.author_id)
                AND friendship.accepted_at IS NOT NULL
            LEFT JOIN LATERAL (
                SELECT sum(weight) AS score FROM tag_weights
                WHERE tag = ANY (p.tags || coalesce(d.tags, '{}'))
            ) topics ON true
            WHERE p.suspended_at IS NULL
            ORDER BY (
                coalesce(topics.score, 0) + coalesce(pw.weight, 0)
                + CASE WHEN friendship.first_user_id IS NULL THEN 0 ELSE 3 END
            ) DESC, md5(${seed} || p.id::text), p.id
            LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}
        `;
        const ids = ranked.map((row) => row.id);
        const posts = await tx.post.findMany({ where: { id: { in: ids } }, select: postSelect });
        const byId = new Map(posts.map((post) => [post.id, toPostListItem(post)]));
        const items = ids.map((id) => byId.get(id)!);
        const total = await tx.post.count({ where: { suspendedAt: null } });
        return { items, page: input.page, pageSize: input.pageSize, total };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
