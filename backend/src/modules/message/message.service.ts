import { AppError } from "../../common/errors/app-error.js";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

const publicProfile = {
    id: true,
    userProfiles: { select: { firstName: true, lastName: true } },
} satisfies Prisma.AuthUserSelect;

const messageSelect = {
    id: true,
    senderId: true,
    body: true,
    createdAt: true,
} satisfies Prisma.PrivateMessageSelect;

const conversationSelect = {
    id: true,
    firstUser: { select: publicProfile },
    secondUser: { select: publicProfile },
    lastMessageAt: true,
    messages: { take: 1, orderBy: { position: "desc" }, select: messageSelect },
} satisfies Prisma.PrivateConversationSelect;

type ConversationRow = Prisma.PrivateConversationGetPayload<{ select: typeof conversationSelect }>;
type MessageInput = { body: string; clientMessageId: string };
type InboxCursor = { id: string; lastMessageAt: Date };

function memberFilter(userId: string): Prisma.PrivateConversationWhereInput {
    return { OR: [{ firstUserId: userId }, { secondUserId: userId }] };
}

function conversationPair(userId: string, recipientId: string) {
    const [firstUserId, secondUserId] = [userId, recipientId].sort();
    return { firstUserId, secondUserId };
}

function conversationNotFound() {
    return new AppError({
        statusCode: 404,
        code: "CONVERSATION_NOT_FOUND",
        message: "Conversation not found.",
    });
}

function travelerNotFound() {
    return new AppError({
        statusCode: 404,
        code: "MESSAGE_RECIPIENT_NOT_FOUND",
        message: "This traveler is unavailable.",
    });
}

function conversationView(row: ConversationRow, userId: string) {
    const participant = row.firstUser.id === userId ? row.secondUser : row.firstUser;
    return {
        id: row.id,
        participant: {
            id: participant.id,
            firstName: participant.userProfiles?.firstName ?? null,
            lastName: participant.userProfiles?.lastName ?? null,
        },
        lastMessage: row.messages[0] ?? null,
        lastMessageAt: row.lastMessageAt,
    };
}

export async function listConversations(userId: string, limit: number, cursor?: InboxCursor) {
    const member = memberFilter(userId);
    const before = cursor && {
        OR: [
            { lastMessageAt: { lt: cursor.lastMessageAt } },
            { lastMessageAt: cursor.lastMessageAt, id: { lt: cursor.id } },
        ],
    };
    const [rows, total] = await prisma.$transaction([
        prisma.privateConversation.findMany({
            where: before ? { AND: [member, before] } : member,
            select: conversationSelect,
            orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
            take: limit + 1,
        }),
        prisma.privateConversation.count({ where: member }),
    ], { isolationLevel: "RepeatableRead" });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
        items: page.map(row => conversationView(row, userId)),
        nextCursor: rows.length > limit && last ? last.lastMessageAt.toISOString() + "/" + last.id : null,
        total,
    };
}

export async function getConversation(userId: string, id: string) {
    const [row] = await prisma.$transaction([
        prisma.privateConversation.findFirst({
            where: { id, ...memberFilter(userId) },
            select: conversationSelect,
        }),
    ], { isolationLevel: "RepeatableRead" });
    if (!row) throw conversationNotFound();
    return conversationView(row, userId);
}

export async function findConversationId(userId: string, recipientId: string) {
    const row = await prisma.privateConversation.findUnique({
        where: { firstUserId_secondUserId: conversationPair(userId, recipientId) },
        select: { id: true },
    });
    return row?.id ?? null;
}

export async function listMessages(
    userId: string,
    conversationId: string,
    limit: number,
    anchorId: string | undefined,
    newer: boolean,
) {
    return prisma.$transaction(async tx => {
        const where = { id: conversationId, ...memberFilter(userId) };
        const thread = await tx.privateConversation.findFirst({
            where,
            select: { lastMessagePosition: true },
        });
        if (!thread) throw conversationNotFound();

        let position: number | undefined;
        if (anchorId) {
            const anchor = await tx.privateMessage.findFirst({
                where: { id: anchorId, conversation: where },
                select: { position: true },
            });
            if (!anchor) {
                throw new AppError({
                    statusCode: 400,
                    code: "INVALID_MESSAGE_CURSOR",
                    message: "The message cursor is unavailable.",
                });
            }
            position = anchor.position;
        }

        const rows = await tx.privateMessage.findMany({
            where: {
                conversation: where,
                ...(position !== undefined && { position: newer ? { gt: position } : { lt: position } }),
            },
            orderBy: { position: newer ? "asc" : "desc" },
            take: limit + 1,
            select: messageSelect,
        });
        return {
            items: rows.slice(0, limit),
            nextCursor: rows.length > limit ? rows[limit - 1].id : null,
            total: thread.lastMessagePosition,
        };
    }, { isolationLevel: "RepeatableRead" });
}

async function requireRecipient(tx: Prisma.TransactionClient, recipientId: string) {
    const recipient = await tx.authUser.findUnique({
        where: { id: recipientId, status: "ACTIVE", emailVerified: true },
        select: { id: true },
    });
    if (!recipient) throw travelerNotFound();
}

type ConversationLock = {
    first_user_id: string;
    second_user_id: string;
    last_message_position: number;
    last_message_at: Date;
};

async function appendMessage(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
    input: MessageInput,
) {
    // Serialize writes to this conversation so a poll cannot skip a message
    // whose position was reserved earlier but whose transaction committed later.
    const [thread] = await tx.$queryRaw<ConversationLock[]>`
        SELECT first_user_id, second_user_id, last_message_position, last_message_at
        FROM private_conversations
        WHERE id = ${id}::uuid AND ${userId}::uuid IN (first_user_id, second_user_id)
        FOR UPDATE
    `;
    if (!thread) throw conversationNotFound();

    const key = { senderId: userId, clientMessageId: input.clientMessageId };
    const findReplay = () => tx.privateMessage.findUnique({
        where: { senderId_clientMessageId: key },
        select: { ...messageSelect, conversationId: true },
    });
    const replay = (previous: NonNullable<Awaited<ReturnType<typeof findReplay>>>) => {
        const { conversationId, ...message } = previous;
        if (conversationId !== id || message.body !== input.body) {
            throw new AppError({
                statusCode: 409,
                code: "MESSAGE_IDEMPOTENCY_CONFLICT",
                message: "This message identifier was already used.",
            });
        }
        return message;
    };

    const previous = await findReplay();
    if (previous) return replay(previous);

    const recipient = thread.first_user_id === userId ? thread.second_user_id : thread.first_user_id;
    await requireRecipient(tx, recipient);
    const position = thread.last_message_position + 1;
    const createdAt = new Date(Math.max(Date.now(), thread.last_message_at.getTime()));
    const [message] = await tx.privateMessage.createManyAndReturn({
        data: [{ ...key, conversationId: id, position, body: input.body, createdAt }],
        select: messageSelect,
        skipDuplicates: true,
    });
    if (!message) {
        const concurrent = await findReplay();
        if (concurrent) return replay(concurrent);
        throw new Error("Could not insert a new private message at the reserved position.");
    }

    await tx.privateConversation.update({
        where: { id },
        data: { lastMessageAt: createdAt, lastMessagePosition: position },
    });
    return message;
}

export async function startConversation(userId: string, recipientId: string, input: MessageInput) {
    if (userId === recipientId) {
        throw new AppError({
            statusCode: 400,
            code: "SELF_MESSAGE",
            message: "Choose another traveler to message.",
        });
    }
    const pair = conversationPair(userId, recipientId);
    try {
        return await prisma.$transaction(async tx => {
            const where = { firstUserId_secondUserId: pair };
            let thread = await tx.privateConversation.findUnique({ where, select: { id: true } });
            if (!thread) {
                await requireRecipient(tx, recipientId);
                await tx.privateConversation.createMany({ data: [pair], skipDuplicates: true });
                thread = await tx.privateConversation.findUnique({ where, select: { id: true } });
            }
            if (!thread) throw travelerNotFound();
            const message = await appendMessage(tx, userId, thread.id, input);
            return { conversationId: thread.id, message };
        }, { isolationLevel: "ReadCommitted" });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            throw travelerNotFound();
        }
        throw error;
    }
}

export function sendMessage(userId: string, id: string, input: MessageInput) {
    return prisma.$transaction(tx => appendMessage(tx, userId, id, input), { isolationLevel: "ReadCommitted" });
}
