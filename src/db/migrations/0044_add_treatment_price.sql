ALTER TABLE "treatment"
ADD COLUMN IF NOT EXISTS "price" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "treatment"
DROP CONSTRAINT IF EXISTS "treatment_price_non_negative_check";
--> statement-breakpoint
ALTER TABLE "treatment"
ADD CONSTRAINT "treatment_price_non_negative_check" CHECK ("price" >= 0);
