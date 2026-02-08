-- Phase 5: Replace dentist.user_id + dentist.organization_id with dentist.member_id FK
-- This migration is data-aware: it populates member_id from existing user_id + organization_id

-- Step 1: Add new member_id column (nullable initially)
ALTER TABLE "dentist" ADD COLUMN "member_id" text;

-- Step 2: Populate member_id from existing user_id + organization_id
UPDATE "dentist" d
SET "member_id" = m.id
FROM "member" m
WHERE m.user_id = d.user_id
  AND m.organization_id = d.organization_id;

-- Step 3: Delete orphaned dentist rows that have no matching member
DELETE FROM "dentist"
WHERE "member_id" IS NULL;

-- Step 4: Make member_id NOT NULL
ALTER TABLE "dentist" ALTER COLUMN "member_id" SET NOT NULL;

-- Step 5: Add FK constraint
ALTER TABLE "dentist"
  ADD CONSTRAINT "dentist_member_id_member_id_fk"
  FOREIGN KEY ("member_id") REFERENCES "member"("id")
  ON DELETE CASCADE
  ON UPDATE NO ACTION;

-- Step 6: Drop old constraints that reference user_id / organization_id
ALTER TABLE "dentist" DROP CONSTRAINT IF EXISTS "dentist_user_org_unique";
ALTER TABLE "dentist" DROP CONSTRAINT IF EXISTS "dentist_user_id_user_id_fk";
ALTER TABLE "dentist" DROP CONSTRAINT IF EXISTS "dentist_organization_id_organization_id_fk";

-- Step 7: Drop old index
DROP INDEX IF EXISTS "dentist_org_active_idx";

-- Step 8: Drop old columns
ALTER TABLE "dentist" DROP COLUMN IF EXISTS "user_id";
ALTER TABLE "dentist" DROP COLUMN IF EXISTS "organization_id";

-- Step 9: Add new unique constraint on member_id
ALTER TABLE "dentist"
  ADD CONSTRAINT "dentist_member_unique"
  UNIQUE ("member_id");

-- Step 10: Add new index for active dentists by member_id
CREATE INDEX "dentist_member_active_idx"
  ON "dentist" ("member_id")
  WHERE "deleted_at" IS NULL;
