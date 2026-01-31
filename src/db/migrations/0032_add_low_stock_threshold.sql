-- Drop the status index since we're removing the status column
DROP INDEX IF EXISTS "branch_stock_status_idx";--> statement-breakpoint

-- Drop the status column if it exists (status will be computed dynamically)
ALTER TABLE "branch_stock" DROP COLUMN IF EXISTS "status";--> statement-breakpoint

-- Drop low_stock_threshold if it exists with wrong type, then add it fresh
ALTER TABLE "branch_stock" DROP COLUMN IF EXISTS "low_stock_threshold";--> statement-breakpoint

-- Add low_stock_threshold column to branch_stock
ALTER TABLE "branch_stock" ADD COLUMN "low_stock_threshold" integer DEFAULT 5 NOT NULL;
