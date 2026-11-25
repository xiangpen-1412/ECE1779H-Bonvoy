-- Add email verification without changing already-applied authentication history.
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_email_verification_tokens_expiry"
        CHECK ("expires_at" > "created_at"),
    CONSTRAINT "ck_email_verification_tokens_consumed_at"
        CHECK ("consumed_at" IS NULL OR "consumed_at" >= "created_at")
);

CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key"
    ON "email_verification_tokens"("token_hash");
CREATE INDEX "email_verification_tokens_user_id_created_at_idx"
    ON "email_verification_tokens"("user_id", "created_at");
CREATE INDEX "email_verification_tokens_expires_at_idx"
    ON "email_verification_tokens"("expires_at");

ALTER TABLE "email_verification_tokens"
    ADD CONSTRAINT "email_verification_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "auth_users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
