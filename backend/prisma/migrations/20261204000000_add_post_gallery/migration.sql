-- Additive: legacy cover columns and existing image objects remain unchanged.
ALTER TABLE "posts"
  ADD COLUMN "additional_images" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "image_upload_id" UUID;
ALTER TABLE "posts" ADD CONSTRAINT "posts_gallery_limit"
  CHECK (jsonb_typeof("additional_images") = 'array' AND jsonb_array_length("additional_images") <= 7);
