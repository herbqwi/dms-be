-- Create stock_status enum if it doesn't exist
DO $$ BEGIN
    CREATE TYPE "public"."stock_status" AS ENUM('in_stock', 'low_stock', 'out_of_stock');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

-- Create two_factor table if it doesn't exist
CREATE TABLE IF NOT EXISTS "two_factor" (
	"id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" text NOT NULL
);
--> statement-breakpoint

-- Create payment_distribution table if it doesn't exist
CREATE TABLE IF NOT EXISTS "payment_distribution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"dentist_id" uuid NOT NULL,
	"procedure_id" uuid,
	"amount" integer NOT NULL,
	"commission_rate" integer NOT NULL,
	"dentist_share" integer NOT NULL,
	"clinic_share" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

-- Create member_permission table if it doesn't exist
CREATE TABLE IF NOT EXISTS "member_permission" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"permission_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_permission_unique" UNIQUE("member_id","permission_id")
);
--> statement-breakpoint

-- Create branch_stock table if it doesn't exist
CREATE TABLE IF NOT EXISTS "branch_stock" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stock_item_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"status" "stock_status" DEFAULT 'in_stock' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_stock_item_branch_unique" UNIQUE("stock_item_id","branch_id")
);
--> statement-breakpoint

-- Create procedure_stock_item table if it doesn't exist
CREATE TABLE IF NOT EXISTS "procedure_stock_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"procedure_id" uuid NOT NULL,
	"stock_item_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

-- Create stock_item table if it doesn't exist
CREATE TABLE IF NOT EXISTS "stock_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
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
--> statement-breakpoint

-- Create user_preferences table if it doesn't exist
CREATE TABLE IF NOT EXISTS "user_preferences" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"font_size" text DEFAULT 'medium' NOT NULL,
	"primary_color" text DEFAULT '#3b82f6' NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"starred_colors" json DEFAULT '[]'::json NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint

-- Alter audit_log columns if needed (these will fail silently if already correct type)
DO $$ BEGIN
    ALTER TABLE "audit_log" ALTER COLUMN "organization_id" SET DATA TYPE text;
EXCEPTION
    WHEN others THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "audit_log" ALTER COLUMN "user_id" SET DATA TYPE text;
EXCEPTION
    WHEN others THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "audit_log" ALTER COLUMN "entity_id" SET DATA TYPE text;
EXCEPTION
    WHEN others THEN null;
END $$;--> statement-breakpoint

-- Add columns if they don't exist
DO $$ BEGIN
    ALTER TABLE "appointment" ADD COLUMN "procedure_id" uuid;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "user" ADD COLUMN "two_factor_enabled" boolean DEFAULT false;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "user" ADD COLUMN "is_super_admin" boolean DEFAULT false NOT NULL;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "dentist" ADD COLUMN "commission_rate" integer DEFAULT 100 NOT NULL;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "dentist" ADD COLUMN "deleted_at" timestamp with time zone;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "treatment_procedure" ADD COLUMN "teeth_data" jsonb;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;--> statement-breakpoint

-- Add foreign key constraints if they don't exist
DO $$ BEGIN
    ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_distribution_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_distribution_dentist_id_dentist_id_fk" FOREIGN KEY ("dentist_id") REFERENCES "public"."dentist"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_distribution_procedure_id_treatment_procedure_id_fk" FOREIGN KEY ("procedure_id") REFERENCES "public"."treatment_procedure"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "member_permission" ADD CONSTRAINT "member_permission_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "member_permission" ADD CONSTRAINT "member_permission_permission_id_permission_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permission"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "branch_stock" ADD CONSTRAINT "branch_stock_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "branch_stock" ADD CONSTRAINT "branch_stock_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_procedure_id_treatment_procedure_id_fk" FOREIGN KEY ("procedure_id") REFERENCES "public"."treatment_procedure"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

-- Create indexes if they don't exist
CREATE INDEX IF NOT EXISTS "payment_distribution_payment_idx" ON "payment_distribution" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_distribution_dentist_idx" ON "payment_distribution" USING btree ("dentist_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_permission_member_idx" ON "member_permission" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "branch_stock_item_idx" ON "branch_stock" USING btree ("stock_item_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "branch_stock_branch_idx" ON "branch_stock" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "branch_stock_status_idx" ON "branch_stock" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procedure_stock_item_procedure_idx" ON "procedure_stock_item" USING btree ("procedure_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procedure_stock_item_stock_idx" ON "procedure_stock_item" USING btree ("stock_item_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procedure_stock_item_branch_idx" ON "procedure_stock_item" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_organization_idx" ON "stock_item" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_category_idx" ON "stock_item" USING btree ("category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_vendor_idx" ON "stock_item" USING btree ("vendor");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_name_idx" ON "stock_item" USING btree ("name");--> statement-breakpoint

DO $$ BEGIN
    ALTER TABLE "appointment" ADD CONSTRAINT "appointment_procedure_id_treatment_procedure_id_fk" FOREIGN KEY ("procedure_id") REFERENCES "public"."treatment_procedure"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "appointment_procedure_idx" ON "appointment" USING btree ("procedure_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_organization_idx" ON "audit_log" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_user_idx" ON "audit_log" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dentist_deleted_at_idx" ON "dentist" USING btree ("deleted_at");
