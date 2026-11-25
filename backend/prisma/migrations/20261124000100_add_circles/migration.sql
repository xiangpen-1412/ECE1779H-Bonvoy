CREATE TABLE "friendships" (
    "first_user_id" UUID NOT NULL,
    "second_user_id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("first_user_id", "second_user_id"),
    CONSTRAINT "friendships_ordered_users" CHECK ("first_user_id" < "second_user_id"),
    CONSTRAINT "friendships_requester_participates" CHECK ("requester_id" IN ("first_user_id", "second_user_id")),
    CONSTRAINT "friendships_first_user_id_fkey" FOREIGN KEY ("first_user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "friendships_second_user_id_fkey" FOREIGN KEY ("second_user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "friendships_second_user_id_first_user_id_idx" ON "friendships"("second_user_id", "first_user_id");

CREATE TABLE "travel_groups" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(280),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_groups_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "travel_groups_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "travel_groups_owner_id_idx" ON "travel_groups"("owner_id");

CREATE TABLE "travel_group_members" (
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_group_members_pkey" PRIMARY KEY ("group_id", "user_id"),
    CONSTRAINT "travel_group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "travel_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "travel_group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "travel_group_members_user_id_group_id_idx" ON "travel_group_members"("user_id", "group_id");
