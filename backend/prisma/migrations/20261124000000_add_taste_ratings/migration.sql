CREATE TYPE "taste_rating" AS ENUM ('liked', 'okay', 'disliked');

CREATE TABLE "destination_taste_ratings" (
    "user_id" UUID NOT NULL,
    "destination_id" UUID NOT NULL,
    "rating" "taste_rating" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "destination_taste_ratings_pkey" PRIMARY KEY ("user_id", "destination_id")
);

CREATE TABLE "taste_restaurants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subtitle" TEXT,
    "city" TEXT,
    "region" TEXT,
    "country" TEXT,
    "attribution" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "taste_restaurants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "restaurant_taste_ratings" (
    "user_id" UUID NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "rating" "taste_rating" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "restaurant_taste_ratings_pkey" PRIMARY KEY ("user_id", "restaurant_id")
);

CREATE INDEX "destination_taste_ratings_destination_id_idx" ON "destination_taste_ratings"("destination_id");
CREATE INDEX "restaurant_taste_ratings_restaurant_id_idx" ON "restaurant_taste_ratings"("restaurant_id");

ALTER TABLE "destination_taste_ratings" ADD CONSTRAINT "destination_taste_ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "destination_taste_ratings" ADD CONSTRAINT "destination_taste_ratings_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "restaurant_taste_ratings" ADD CONSTRAINT "restaurant_taste_ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "restaurant_taste_ratings" ADD CONSTRAINT "restaurant_taste_ratings_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "taste_restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
