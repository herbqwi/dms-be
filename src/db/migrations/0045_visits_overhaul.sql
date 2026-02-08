-- Phase 1: Drop dependent tables and columns

-- Drop procedure_stock_item (references treatment_procedure)
DROP TABLE IF EXISTS "procedure_stock_item" CASCADE;

-- Drop payment_distribution (references treatment_procedure)
DROP TABLE IF EXISTS "payment_distribution" CASCADE;

-- Remove treatment_plan/procedure references from appointment
ALTER TABLE "appointment" DROP COLUMN IF EXISTS "treatment_plan_id";
ALTER TABLE "appointment" DROP COLUMN IF EXISTS "procedure_id";
DROP INDEX IF EXISTS "appointment_procedure_idx";

-- Remove treatment_plan reference from invoice
ALTER TABLE "invoice" DROP COLUMN IF EXISTS "treatment_plan_id";
DROP INDEX IF EXISTS "invoice_treatment_plan_idx";

-- Drop treatment_procedure table
DROP TABLE IF EXISTS "treatment_procedure" CASCADE;

-- Drop treatment_plan table
DROP TABLE IF EXISTS "treatment_plan" CASCADE;

-- Drop old enums
DROP TYPE IF EXISTS "treatment_plan_status";
DROP TYPE IF EXISTS "procedure_status";

-- Phase 2: Create new tables

-- Create visit status enum
DO $$ BEGIN
  CREATE TYPE "visit_status" AS ENUM('draft', 'scheduled', 'in_progress', 'completed', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create visit table
CREATE TABLE IF NOT EXISTS "visit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "patient_id" uuid NOT NULL REFERENCES "patient"("id") ON DELETE CASCADE,
  "dentist_id" uuid NOT NULL REFERENCES "dentist"("id") ON DELETE RESTRICT,
  "branch_id" uuid NOT NULL REFERENCES "branch"("id") ON DELETE CASCADE,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "title" text,
  "notes" text,
  "status" "visit_status" DEFAULT 'draft' NOT NULL,
  "scheduled_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "visit_org_patient_idx" ON "visit" ("organization_id", "patient_id");
CREATE INDEX IF NOT EXISTS "visit_org_status_created_idx" ON "visit" ("organization_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "visit_org_dentist_idx" ON "visit" ("organization_id", "dentist_id");
CREATE INDEX IF NOT EXISTS "visit_patient_created_idx" ON "visit" ("patient_id", "created_at");
CREATE INDEX IF NOT EXISTS "visit_branch_idx" ON "visit" ("branch_id");

-- Create tooth_treatment table
CREATE TABLE IF NOT EXISTS "tooth_treatment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "visit_id" uuid NOT NULL REFERENCES "visit"("id") ON DELETE CASCADE,
  "tooth_number" integer NOT NULL,
  "treatment_id" uuid NOT NULL REFERENCES "treatment"("id") ON DELETE CASCADE,
  "price_override" integer,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tooth_treatment_tooth_number_check" CHECK ("tooth_number" >= 11 AND "tooth_number" <= 48),
  CONSTRAINT "tooth_treatment_price_override_check" CHECK ("price_override" IS NULL OR "price_override" >= 0)
);

CREATE INDEX IF NOT EXISTS "tooth_treatment_visit_idx" ON "tooth_treatment" ("visit_id");
CREATE INDEX IF NOT EXISTS "tooth_treatment_org_idx" ON "tooth_treatment" ("organization_id");
CREATE INDEX IF NOT EXISTS "tooth_treatment_tooth_idx" ON "tooth_treatment" ("tooth_number");
CREATE INDEX IF NOT EXISTS "tooth_treatment_treatment_idx" ON "tooth_treatment" ("treatment_id");

-- Phase 3: Add new columns to existing tables

-- Add visit_id to invoice
ALTER TABLE "invoice" ADD COLUMN IF NOT EXISTS "visit_id" uuid REFERENCES "visit"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "invoice_visit_idx" ON "invoice" ("visit_id");

-- Add visit_id to appointment
ALTER TABLE "appointment" ADD COLUMN IF NOT EXISTS "visit_id" uuid REFERENCES "visit"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "appointment_visit_idx" ON "appointment" ("visit_id");

-- Recreate payment_distribution with visit_id instead of procedure_id
CREATE TABLE IF NOT EXISTS "payment_distribution" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payment_id" uuid NOT NULL REFERENCES "payment"("id") ON DELETE CASCADE,
  "dentist_id" uuid REFERENCES "dentist"("id") ON DELETE SET NULL,
  "visit_id" uuid REFERENCES "visit"("id") ON DELETE SET NULL,
  "amount" integer NOT NULL,
  "commission_rate" integer NOT NULL,
  "dentist_share" real NOT NULL,
  "clinic_share" real NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payment_dist_amount_check" CHECK ("amount" >= 0),
  CONSTRAINT "payment_dist_dentist_share_check" CHECK ("dentist_share" >= 0),
  CONSTRAINT "payment_dist_clinic_share_check" CHECK ("clinic_share" >= 0)
);

CREATE INDEX IF NOT EXISTS "payment_distribution_payment_idx" ON "payment_distribution" ("payment_id");
CREATE INDEX IF NOT EXISTS "payment_distribution_dentist_idx" ON "payment_distribution" ("dentist_id");
CREATE INDEX IF NOT EXISTS "payment_distribution_visit_idx" ON "payment_distribution" ("visit_id");
