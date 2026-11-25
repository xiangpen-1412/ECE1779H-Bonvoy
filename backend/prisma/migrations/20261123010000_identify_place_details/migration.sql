-- AlterTable
ALTER TABLE "destinations" ADD COLUMN     "canonical_place_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "destinations_provider_canonical_place_id_key" ON "destinations"("provider", "canonical_place_id");
