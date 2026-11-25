BEGIN;

-- AlterTable
ALTER TABLE "destinations" ADD COLUMN     "attribution" TEXT,
ADD COLUMN     "external_place_id" TEXT,
ADD COLUMN     "provider" VARCHAR(32),
ADD COLUMN     "subtitle" TEXT,
ALTER COLUMN "name" SET DATA TYPE TEXT,
ALTER COLUMN "country" DROP NOT NULL,
ALTER COLUMN "country" SET DATA TYPE TEXT,
ALTER COLUMN "summary" DROP NOT NULL;

-- AlterTable
ALTER TABLE "posts" ALTER COLUMN "destination_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "destinations_provider_external_place_id_key" ON "destinations"("provider", "external_place_id");

COMMIT;
