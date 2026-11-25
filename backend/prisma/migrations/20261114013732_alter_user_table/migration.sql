/*
  Warnings:

  - You are about to drop the column `first_name` on the `auth_users` table. All the data in the column will be lost.
  - You are about to drop the column `last_name` on the `auth_users` table. All the data in the column will be lost.
  - Added the required column `first_name` to the `user_profiles` table without a default value. This is not possible if the table is not empty.
  - Added the required column `last_name` to the `user_profiles` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "auth_users" DROP COLUMN "first_name",
DROP COLUMN "last_name";

-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN     "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "first_name" VARCHAR(100) NOT NULL,
ADD COLUMN     "last_name" VARCHAR(100) NOT NULL,
ADD COLUMN     "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
