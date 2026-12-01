BEGIN;

CREATE TABLE "auth_roles" (
    "name" VARCHAR(32) PRIMARY KEY
);

ALTER TABLE "auth_users"
    ADD COLUMN "role_name" VARCHAR(32),
    ADD CONSTRAINT "auth_users_role_name_fkey"
        FOREIGN KEY ("role_name") REFERENCES "auth_roles"("name")
        ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "auth_roles" ("name") VALUES ('administrator');

-- Transfer the existing administrator once; newly registered users have no role.
UPDATE "auth_users" SET "role_name" = 'administrator'
WHERE "id" = 'e31e3518-216e-4020-89d0-a3931ab78438'
  AND "email_verified" AND "status" = 'ACTIVE';

COMMIT;
