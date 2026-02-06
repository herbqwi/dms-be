-- Add low_stock_threshold column to stock_item table
ALTER TABLE "stock_item" ADD COLUMN "low_stock_threshold" integer DEFAULT 5 NOT NULL;--> statement-breakpoint

-- Migrate existing data: use MAX threshold from branch_stock for each stock_item
UPDATE "stock_item" 
SET "low_stock_threshold" = COALESCE(
  (SELECT MAX("low_stock_threshold") FROM "branch_stock" WHERE "stock_item_id" = "stock_item"."id"),
  5
);--> statement-breakpoint

-- Drop low_stock_threshold column from branch_stock table
ALTER TABLE "branch_stock" DROP COLUMN "low_stock_threshold";
