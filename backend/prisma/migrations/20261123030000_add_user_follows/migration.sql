-- CreateTable
CREATE TABLE "user_follows" (
    "follower_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_follows_pkey" PRIMARY KEY ("follower_id","author_id")
);

-- CreateIndex
CREATE INDEX "user_follows_author_id_follower_id_idx" ON "user_follows"("author_id", "follower_id");

-- AddForeignKey
ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_follows" ADD CONSTRAINT "user_follows_distinct_users" CHECK ("author_id" <> "follower_id");
