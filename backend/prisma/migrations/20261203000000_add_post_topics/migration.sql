ALTER TABLE "posts"
ADD COLUMN "topic_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "topic_version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "topic_input_hash" CHAR(64);

CREATE INDEX "posts_topic_keys_idx" ON "posts" USING GIN ("topic_keys");
CREATE INDEX "posts_topic_version_id_idx" ON "posts" ("topic_version", "id");

-- Old application processes can still edit a post during rollout or after rollback.
CREATE FUNCTION "invalidate_post_topics_on_text_change"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF (NEW."title" IS DISTINCT FROM OLD."title" OR NEW."content" IS DISTINCT FROM OLD."content")
       AND NEW."topic_input_hash" IS NOT DISTINCT FROM OLD."topic_input_hash" THEN
        NEW."topic_keys" := ARRAY[]::TEXT[];
        NEW."topic_version" := 0;
        NEW."topic_input_hash" := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "posts_invalidate_topics_on_text_change"
BEFORE UPDATE OF "title", "content" ON "posts"
FOR EACH ROW EXECUTE FUNCTION "invalidate_post_topics_on_text_change"();
