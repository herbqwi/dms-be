-- Expenses Migration
-- Creates tables for expense tracking: expense, expense_item

-- Create expense_category enum
DO $$ BEGIN
    CREATE TYPE expense_category AS ENUM ('stock_purchase', 'other');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create expense table
CREATE TABLE IF NOT EXISTS "expense" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
    "branch_id" uuid REFERENCES "branch"("id") ON DELETE SET NULL,
    "category" expense_category DEFAULT 'other' NOT NULL,
    "total_amount" integer NOT NULL,
    "notes" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Create expense_item table (junction for expense-stock relationship)
CREATE TABLE IF NOT EXISTS "expense_item" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "expense_id" uuid NOT NULL REFERENCES "expense"("id") ON DELETE CASCADE,
    "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE RESTRICT,
    "quantity" integer NOT NULL,
    "unit_price" integer NOT NULL,
    "total_price" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Create indexes for expense
CREATE INDEX IF NOT EXISTS "expense_organization_idx" ON "expense" ("organization_id");
CREATE INDEX IF NOT EXISTS "expense_branch_idx" ON "expense" ("branch_id");
CREATE INDEX IF NOT EXISTS "expense_category_idx" ON "expense" ("category");
CREATE INDEX IF NOT EXISTS "expense_created_at_idx" ON "expense" ("created_at");

-- Create indexes for expense_item
CREATE INDEX IF NOT EXISTS "expense_item_expense_idx" ON "expense_item" ("expense_id");
CREATE INDEX IF NOT EXISTS "expense_item_stock_idx" ON "expense_item" ("stock_item_id");
