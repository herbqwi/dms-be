-- Add active status to patients (idempotent: skip if column exists)
DO $$ BEGIN
    ALTER TABLE "patient" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
--> statement-breakpoint
