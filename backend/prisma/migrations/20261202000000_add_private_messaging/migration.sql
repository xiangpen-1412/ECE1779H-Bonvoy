CREATE TABLE "private_conversations" (
    "id" UUID NOT NULL,
    "first_user_id" UUID NOT NULL,
    "second_user_id" UUID NOT NULL,
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "private_conversations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "private_conversations_ordered_users" CHECK ("first_user_id" < "second_user_id"),
    CONSTRAINT "private_conversations_first_user_id_fkey" FOREIGN KEY ("first_user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "private_conversations_second_user_id_fkey" FOREIGN KEY ("second_user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "private_conversations_first_user_id_second_user_id_key" ON "private_conversations"("first_user_id", "second_user_id");
CREATE INDEX "private_conversations_first_user_id_last_message_at_id_idx" ON "private_conversations"("first_user_id", "last_message_at", "id");
CREATE INDEX "private_conversations_second_user_id_last_message_at_id_idx" ON "private_conversations"("second_user_id", "last_message_at", "id");

CREATE TABLE "private_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "sender_id" UUID NOT NULL,
    "client_message_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "private_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "private_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "private_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "private_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "private_messages_conversation_id_position_key" ON "private_messages"("conversation_id", "position");
CREATE UNIQUE INDEX "private_messages_sender_id_client_message_id_key" ON "private_messages"("sender_id", "client_message_id");
