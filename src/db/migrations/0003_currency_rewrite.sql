-- Currency Rewrite Migration
-- Adds organization currency, converts monetary columns to numeric(30,12),
-- and creates currency conversion audit tables.

-- 1. Create clinic_currency enum
DO $$ BEGIN
  CREATE TYPE "public"."clinic_currency" AS ENUM('ILS', 'USD');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Add currency column to organization (default ILS for existing and new orgs)
ALTER TABLE "organization" ADD COLUMN "currency" "public"."clinic_currency" NOT NULL DEFAULT 'ILS';

-- 3. Convert monetary columns from integer/real to numeric(30,12)

-- invoice.total_amount: integer -> numeric(30,12)
ALTER TABLE "invoice" ALTER COLUMN "total_amount" SET DATA TYPE numeric(30,12) USING "total_amount"::numeric(30,12);
ALTER TABLE "invoice" ALTER COLUMN "total_amount" SET DEFAULT '0';

-- payment.amount: integer -> numeric(30,12)
ALTER TABLE "payment" ALTER COLUMN "amount" SET DATA TYPE numeric(30,12) USING "amount"::numeric(30,12);

-- payment_distribution.amount: integer -> numeric(30,12)
ALTER TABLE "payment_distribution" ALTER COLUMN "amount" SET DATA TYPE numeric(30,12) USING "amount"::numeric(30,12);

-- payment_distribution.dentist_share: real -> numeric(30,12)
ALTER TABLE "payment_distribution" ALTER COLUMN "dentist_share" SET DATA TYPE numeric(30,12) USING "dentist_share"::numeric(30,12);

-- payment_distribution.clinic_share: real -> numeric(30,12)
ALTER TABLE "payment_distribution" ALTER COLUMN "clinic_share" SET DATA TYPE numeric(30,12) USING "clinic_share"::numeric(30,12);

-- treatment.price: integer -> numeric(30,12)
ALTER TABLE "treatment" ALTER COLUMN "price" SET DATA TYPE numeric(30,12) USING "price"::numeric(30,12);
ALTER TABLE "treatment" ALTER COLUMN "price" SET DEFAULT '0';

-- tooth_treatment.price_override: integer -> numeric(30,12)
ALTER TABLE "tooth_treatment" ALTER COLUMN "price_override" SET DATA TYPE numeric(30,12) USING "price_override"::numeric(30,12);

-- expense.total_amount: integer -> numeric(30,12)
ALTER TABLE "expense" ALTER COLUMN "total_amount" SET DATA TYPE numeric(30,12) USING "total_amount"::numeric(30,12);

-- expense_item.unit_price: integer -> numeric(30,12)
ALTER TABLE "expense_item" ALTER COLUMN "unit_price" SET DATA TYPE numeric(30,12) USING "unit_price"::numeric(30,12);

-- expense_item.total_price: integer -> numeric(30,12)
ALTER TABLE "expense_item" ALTER COLUMN "total_price" SET DATA TYPE numeric(30,12) USING "total_price"::numeric(30,12);

-- stock_item.asset_value: integer -> numeric(30,12)
ALTER TABLE "stock_item" ALTER COLUMN "asset_value" SET DATA TYPE numeric(30,12) USING "asset_value"::numeric(30,12);
ALTER TABLE "stock_item" ALTER COLUMN "asset_value" SET DEFAULT '0';

-- 4. Recreate check constraints to work with numeric type
-- (existing integer checks still valid for numeric, but recreate for clarity)

-- Drop and recreate invoice checks
ALTER TABLE "invoice" DROP CONSTRAINT IF EXISTS "invoice_total_amount_check";
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_total_amount_check" CHECK ("total_amount" >= 0);

-- Drop and recreate payment checks
ALTER TABLE "payment" DROP CONSTRAINT IF EXISTS "payment_amount_check";
ALTER TABLE "payment" ADD CONSTRAINT "payment_amount_check" CHECK ("amount" > 0);

-- Drop and recreate payment_distribution checks
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_amount_check";
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_dentist_share_check";
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_dentist_share_check" CHECK ("dentist_share" >= 0);
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_clinic_share_check";
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_clinic_share_check" CHECK ("clinic_share" >= 0);

-- Drop and recreate tooth_treatment price override check
ALTER TABLE "tooth_treatment" DROP CONSTRAINT IF EXISTS "tooth_treatment_price_override_check";
ALTER TABLE "tooth_treatment" ADD CONSTRAINT "tooth_treatment_price_override_check" CHECK ("price_override" IS NULL OR "price_override" >= 0);

-- Drop and recreate expense checks
ALTER TABLE "expense" DROP CONSTRAINT IF EXISTS "expense_total_amount_check";
ALTER TABLE "expense" ADD CONSTRAINT "expense_total_amount_check" CHECK ("total_amount" >= 0);

-- Drop and recreate expense_item checks
ALTER TABLE "expense_item" DROP CONSTRAINT IF EXISTS "expense_item_unit_price_check";
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_unit_price_check" CHECK ("unit_price" >= 0);
ALTER TABLE "expense_item" DROP CONSTRAINT IF EXISTS "expense_item_total_price_check";
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_total_price_check" CHECK ("total_price" >= 0);

-- Drop and recreate stock_item checks
ALTER TABLE "stock_item" DROP CONSTRAINT IF EXISTS "stock_item_asset_value_check";
ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_asset_value_check" CHECK ("asset_value" >= 0);

-- 5. Create conversion_status enum
DO $$ BEGIN
  CREATE TYPE "public"."conversion_status" AS ENUM('pending', 'processing', 'completed', 'failed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 6. Create currency_conversion_batch table
CREATE TABLE IF NOT EXISTS "currency_conversion_batch" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "requested_by" text NOT NULL,
  "from_currency" text NOT NULL,
  "to_currency" text NOT NULL,
  "rate" text NOT NULL,
  "status" "public"."conversion_status" NOT NULL DEFAULT 'pending',
  "requested_at" timestamp with time zone NOT NULL DEFAULT now(),
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "error_message" text,
  "affected_row_counts" jsonb,
  "idempotency_key" text,
  "note" text
);

CREATE INDEX IF NOT EXISTS "ccb_org_status_idx" ON "currency_conversion_batch" ("organization_id", "status");
CREATE INDEX IF NOT EXISTS "ccb_org_requested_at_idx" ON "currency_conversion_batch" ("organization_id", "requested_at");
CREATE INDEX IF NOT EXISTS "ccb_idempotency_idx" ON "currency_conversion_batch" ("organization_id", "idempotency_key");

-- 7. Create currency_conversion_snapshot table
CREATE TABLE IF NOT EXISTS "currency_conversion_snapshot" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "batch_id" uuid NOT NULL REFERENCES "currency_conversion_batch"("id") ON DELETE CASCADE,
  "table_name" text NOT NULL,
  "row_pk" text NOT NULL,
  "previous_row" jsonb NOT NULL,
  "captured_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ccs_batch_table_idx" ON "currency_conversion_snapshot" ("batch_id", "table_name");
CREATE INDEX IF NOT EXISTS "ccs_batch_idx" ON "currency_conversion_snapshot" ("batch_id");
