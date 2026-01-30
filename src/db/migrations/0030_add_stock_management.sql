-- Stock Management Migration
-- Creates tables for inventory management: stock_item, branch_stock, procedure_stock_item

-- Create stock_status enum
DO $$ BEGIN
    CREATE TYPE stock_status AS ENUM ('in_stock', 'low_stock', 'out_of_stock');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create stock_item table (organization-level catalog)
CREATE TABLE IF NOT EXISTS "stock_item" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
    "name" text NOT NULL,
    "category" text,
    "image_url" text,
    "sku" text,
    "vendor" text,
    "description" text,
    "tags" text[],
    "asset_value" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Create branch_stock table (branch-level quantities)
CREATE TABLE IF NOT EXISTS "branch_stock" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
    "branch_id" uuid NOT NULL REFERENCES "branch"("id") ON DELETE CASCADE,
    "quantity" integer DEFAULT 0 NOT NULL,
    "status" stock_status DEFAULT 'in_stock' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "branch_stock_item_branch_unique" UNIQUE ("stock_item_id", "branch_id")
);

-- Create procedure_stock_item table (junction for procedure-stock relationship)
CREATE TABLE IF NOT EXISTS "procedure_stock_item" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "procedure_id" uuid NOT NULL REFERENCES "treatment_procedure"("id") ON DELETE CASCADE,
    "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE RESTRICT,
    "branch_id" uuid NOT NULL REFERENCES "branch"("id") ON DELETE RESTRICT,
    "quantity" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Create indexes for stock_item
CREATE INDEX IF NOT EXISTS "stock_item_organization_idx" ON "stock_item" ("organization_id");
CREATE INDEX IF NOT EXISTS "stock_item_category_idx" ON "stock_item" ("category");
CREATE INDEX IF NOT EXISTS "stock_item_vendor_idx" ON "stock_item" ("vendor");
CREATE INDEX IF NOT EXISTS "stock_item_name_idx" ON "stock_item" ("name");

-- Create indexes for branch_stock
CREATE INDEX IF NOT EXISTS "branch_stock_item_idx" ON "branch_stock" ("stock_item_id");
CREATE INDEX IF NOT EXISTS "branch_stock_branch_idx" ON "branch_stock" ("branch_id");
CREATE INDEX IF NOT EXISTS "branch_stock_status_idx" ON "branch_stock" ("status");

-- Create indexes for procedure_stock_item
CREATE INDEX IF NOT EXISTS "procedure_stock_item_procedure_idx" ON "procedure_stock_item" ("procedure_id");
CREATE INDEX IF NOT EXISTS "procedure_stock_item_stock_idx" ON "procedure_stock_item" ("stock_item_id");
CREATE INDEX IF NOT EXISTS "procedure_stock_item_branch_idx" ON "procedure_stock_item" ("branch_id");
