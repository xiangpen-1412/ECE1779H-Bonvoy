CREATE TABLE "destination_taste_comparisons" (
    "user_id" UUID NOT NULL,
    "first_id" UUID NOT NULL,
    "second_id" UUID NOT NULL,
    "preferred_first" BOOLEAN NOT NULL,
    CONSTRAINT "destination_taste_comparisons_pkey" PRIMARY KEY ("user_id", "first_id", "second_id"),
    CONSTRAINT "destination_taste_comparisons_order" CHECK ("first_id" < "second_id"),
    CONSTRAINT "destination_taste_comparisons_user_id_first_id_fkey" FOREIGN KEY ("user_id", "first_id") REFERENCES "destination_taste_ratings"("user_id", "destination_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "destination_taste_comparisons_user_id_second_id_fkey" FOREIGN KEY ("user_id", "second_id") REFERENCES "destination_taste_ratings"("user_id", "destination_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "destination_taste_comparisons_user_id_second_id_idx" ON "destination_taste_comparisons"("user_id", "second_id");

CREATE TABLE "restaurant_taste_comparisons" (
    "user_id" UUID NOT NULL,
    "first_id" TEXT NOT NULL,
    "second_id" TEXT NOT NULL,
    "preferred_first" BOOLEAN NOT NULL,
    CONSTRAINT "restaurant_taste_comparisons_pkey" PRIMARY KEY ("user_id", "first_id", "second_id"),
    CONSTRAINT "restaurant_taste_comparisons_order" CHECK ("first_id" COLLATE "C" < "second_id" COLLATE "C"),
    CONSTRAINT "restaurant_taste_comparisons_user_id_first_id_fkey" FOREIGN KEY ("user_id", "first_id") REFERENCES "restaurant_taste_ratings"("user_id", "restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "restaurant_taste_comparisons_user_id_second_id_fkey" FOREIGN KEY ("user_id", "second_id") REFERENCES "restaurant_taste_ratings"("user_id", "restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "restaurant_taste_comparisons_user_id_second_id_idx" ON "restaurant_taste_comparisons"("user_id", "second_id");
