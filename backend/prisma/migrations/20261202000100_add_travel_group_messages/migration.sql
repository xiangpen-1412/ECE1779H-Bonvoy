ALTER TABLE "travel_groups" ADD COLUMN "last_message_position" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "travel_group_messages" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "sender_id" UUID NOT NULL,
    "client_message_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_group_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "travel_group_messages_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "travel_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "travel_group_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "travel_group_messages_group_id_position_key" ON "travel_group_messages"("group_id", "position");
CREATE UNIQUE INDEX "travel_group_messages_sender_id_client_message_id_key" ON "travel_group_messages"("sender_id", "client_message_id");
