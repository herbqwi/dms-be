CREATE TABLE IF NOT EXISTS "ownership_transfer_otp" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"current_owner_id" text NOT NULL,
	"new_owner_id" text NOT NULL,
	"otp_hash" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" DROP CONSTRAINT IF EXISTS "procedure_stock_item_stock_item_id_stock_item_id_fk";
EXCEPTION WHEN undefined_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" DROP CONSTRAINT IF EXISTS "procedure_stock_item_branch_id_branch_id_fk";
EXCEPTION WHEN undefined_object THEN NULL;
END $$;
--> statement-breakpoint
DROP INDEX IF EXISTS "branch_stock_status_idx";--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "language" SET DEFAULT 'ar';--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "primary_color" SET DEFAULT '#2e6acd';--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "theme" SET DEFAULT 'light';--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "user" ADD COLUMN "invitation_code" text;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "patient" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "stock_item" ADD COLUMN "low_stock_threshold" integer DEFAULT 5 NOT NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "user_preferences" ADD COLUMN "table_preferences" json DEFAULT '{}'::json NOT NULL;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "ownership_transfer_otp" ADD CONSTRAINT "ownership_transfer_otp_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "ownership_transfer_otp" ADD CONSTRAINT "ownership_transfer_otp_current_owner_id_user_id_fk" FOREIGN KEY ("current_owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "ownership_transfer_otp" ADD CONSTRAINT "ownership_transfer_otp_new_owner_id_user_id_fk" FOREIGN KEY ("new_owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ownership_transfer_otp_org_idx" ON "ownership_transfer_otp" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ownership_transfer_otp_owner_idx" ON "ownership_transfer_otp" USING btree ("current_owner_id");--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "branch_stock" DROP COLUMN "status";
EXCEPTION WHEN undefined_column THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_invitation_code_unique') THEN
        ALTER TABLE "user" ADD CONSTRAINT "user_invitation_code_unique" UNIQUE("invitation_code");
    END IF;
END $$;
