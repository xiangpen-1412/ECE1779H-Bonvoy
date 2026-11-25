ALTER TABLE "posts"
    ADD COLUMN "image_key" TEXT,
    ADD COLUMN "image_mime_type" TEXT,
    ADD COLUMN "image_size" INTEGER;

ALTER TABLE "posts" ADD CONSTRAINT "ck_posts_image_metadata"
    CHECK (
        ("image_key" IS NULL AND "image_mime_type" IS NULL AND "image_size" IS NULL)
        OR
        ("image_key" IS NOT NULL AND "image_mime_type" IS NOT NULL
            AND "image_size" IS NOT NULL
            AND "image_mime_type" IN ('image/jpeg', 'image/png', 'image/webp')
            AND "image_size" > 0 AND "image_size" <= 5242880)
    );
