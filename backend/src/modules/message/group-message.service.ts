import { AppError } from "../../common/errors/app-error.js";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { circlePerson, circlePersonSelect } from "../circle/services/friendship.service.js";

const messageSelect = {
    id: true,
    senderId: true,
    body: true,
    createdAt: true,
    sender: { select: circlePersonSelect },
} satisfies Prisma.TravelGroupMessageSelect;

type GroupRow = { id: string; name: string; ownerId: string; lastMessagePosition: number };
type MessageRow = Prisma.TravelGroupMessageGetPayload<{ select: typeof messageSelect }>;

function groupNotFound() {
    return new AppError({ statusCode: 404, code: "TRAVEL_GROUP_NOT_FOUND", message: "Group not found." });
}

function groupMessage({ sender, ...message }: MessageRow) {
    return { ...message, sender: circlePerson(sender) };
}

async function lockAccessibleGroup(tx: Prisma.TransactionClient, userId: string, groupId: string, writing: boolean) {
    // Lock the group before its membership. The group lock also serializes writes
    // so a committed position cannot overtake an earlier uncommitted position.
    const lock = writing ? Prisma.sql`FOR NO KEY UPDATE` : Prisma.sql`FOR SHARE`;
    const [group] = await tx.$queryRaw<GroupRow[]>`
        SELECT id, name, owner_id AS "ownerId", last_message_position AS "lastMessagePosition"
        FROM travel_groups AS g
        WHERE id = ${groupId}::uuid AND (
            owner_id = ${userId}::uuid OR EXISTS (
                SELECT 1 FROM travel_group_members
                WHERE group_id = g.id AND user_id = ${userId}::uuid
            )
        ) ${lock}
    `;
    if (!group) throw groupNotFound();

    if (group.ownerId !== userId) {
        // Recheck against concurrent removals and hold the row until this request commits.
        const [member] = await tx.$queryRaw<{ user_id: string }[]>`
            SELECT user_id FROM travel_group_members
            WHERE group_id = ${groupId}::uuid AND user_id = ${userId}::uuid
            FOR KEY SHARE
        `;
        if (!member) throw groupNotFound();
    }
    return group;
}

export function getGroupConversation(userId: string, groupId: string) {
    return prisma.$transaction(async tx => {
        const { id, name } = await lockAccessibleGroup(tx, userId, groupId, false);
        return { id, name };
    }, { isolationLevel: "ReadCommitted" });
}

export function listGroupMessages(userId: string, groupId: string, limit: number, anchorId: string | undefined, newer: boolean) {
    return prisma.$transaction(async tx => {
        await lockAccessibleGroup(tx, userId, groupId, false);
        const anchor = anchorId && await tx.travelGroupMessage.findUnique({
            where: { id: anchorId, groupId },
            select: { position: true },
        });
        if (anchorId && !anchor) throw new AppError({
            statusCode: 400,
            code: "INVALID_MESSAGE_CURSOR",
            message: "The message cursor is unavailable.",
        });

        const rows = await tx.travelGroupMessage.findMany({
            where: { groupId, ...(anchor && { position: newer ? { gt: anchor.position } : { lt: anchor.position } }) },
            orderBy: { position: newer ? "asc" : "desc" },
            take: limit + 1,
            select: messageSelect,
        });
        return {
            items: rows.slice(0, limit).map(groupMessage),
            nextCursor: rows.length > limit ? rows[limit - 1].id : null,
            total: await tx.travelGroupMessage.count({ where: { groupId } }),
        };
    }, { isolationLevel: "ReadCommitted" });
}

export function sendGroupMessage(userId: string, groupId: string, input: { body: string; clientMessageId: string }) {
    return prisma.$transaction(async tx => {
        const group = await lockAccessibleGroup(tx, userId, groupId, true);
        const key = { senderId: userId, clientMessageId: input.clientMessageId };
        const position = group.lastMessagePosition + 1;
        const inserted = await tx.travelGroupMessage.createMany({
            data: [{ ...key, groupId, position, body: input.body, createdAt: new Date() }],
            skipDuplicates: true,
        });
        const { groupId: actualGroupId, ...message } = await tx.travelGroupMessage.findUniqueOrThrow({
            where: { senderId_clientMessageId: key },
            select: { ...messageSelect, groupId: true },
        });
        if (actualGroupId !== groupId || message.body !== input.body) throw new AppError({
            statusCode: 409,
            code: "MESSAGE_IDEMPOTENCY_CONFLICT",
            message: "This message identifier was already used.",
        });
        if (inserted.count > 0) {
            await tx.travelGroup.update({ where: { id: groupId }, data: { lastMessagePosition: position }, select: { id: true } });
        }
        return groupMessage(message);
    }, { isolationLevel: "ReadCommitted" });
}
