-- CreateTable
CREATE TABLE "destination_visits" (
    "user_id" UUID NOT NULL,
    "destination_id" UUID NOT NULL,
    "rating" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "destination_visits_pkey" PRIMARY KEY ("user_id","destination_id")
);

-- CreateIndex
CREATE INDEX "destination_visits_destination_id_idx" ON "destination_visits"("destination_id");

-- CreateIndex
CREATE INDEX "destination_visits_user_id_created_at_destination_id_idx" ON "destination_visits"("user_id", "created_at", "destination_id");

-- AddForeignKey
ALTER TABLE "destination_visits" ADD CONSTRAINT "destination_visits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "destination_visits" ADD CONSTRAINT "destination_visits_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "destination_visits" ADD CONSTRAINT "ck_destination_visits_rating" CHECK ("rating" BETWEEN 1 AND 5);
