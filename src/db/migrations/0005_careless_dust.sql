ALTER TABLE IF EXISTS "clinic" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE IF EXISTS "clinic_member" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "branch" DROP CONSTRAINT IF EXISTS "branch_clinic_name_unique";--> statement-breakpoint
ALTER TABLE "branch" DROP CONSTRAINT IF EXISTS "branch_clinic_code_unique";--> statement-breakpoint
ALTER TABLE "branch" DROP CONSTRAINT IF EXISTS "branch_clinic_id_clinic_id_fk";--> statement-breakpoint
DROP INDEX IF EXISTS "branch_clinic_idx";--> statement-breakpoint
DROP TABLE IF EXISTS "clinic" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "clinic_member" CASCADE;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN IF NOT EXISTS "active_organization_id" text;--> statement-breakpoint
ALTER TABLE "branch" ADD COLUMN IF NOT EXISTS "organization_id" text;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name='branch' AND column_name='organization_id' AND is_nullable='NO'
  ) THEN
    ALTER TABLE "branch" ALTER COLUMN "organization_id" SET NOT NULL;
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "branch_organization_idx" ON "branch" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "session" DROP COLUMN IF EXISTS "active_clinic_id";--> statement-breakpoint
ALTER TABLE "branch" DROP COLUMN IF EXISTS "clinic_id";--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'branch_organization_name_unique'
  ) THEN
    ALTER TABLE "branch" ADD CONSTRAINT "branch_organization_name_unique" UNIQUE("organization_id","name");
  END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'branch_organization_code_unique'
  ) THEN
    ALTER TABLE "branch" ADD CONSTRAINT "branch_organization_code_unique" UNIQUE("organization_id","code");
  END IF;
END $$;