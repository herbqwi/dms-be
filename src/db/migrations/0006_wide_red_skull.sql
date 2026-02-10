CREATE TABLE IF NOT EXISTS "visit_stock_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_id" uuid NOT NULL,
	"stock_item_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price" integer NOT NULL,
	"organization_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visit_stock_item_visit_stock_unique" UNIQUE("visit_id","stock_item_id"),
	CONSTRAINT "visit_stock_item_quantity_check" CHECK ("visit_stock_item"."quantity" > 0),
	CONSTRAINT "visit_stock_item_unit_price_check" CHECK ("visit_stock_item"."unit_price" >= 0)
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "dentist" DROP CONSTRAINT IF EXISTS "dentist_member_id_member_id_fk"; EXCEPTION WHEN undefined_object THEN NULL; END $$;
--> statement-breakpoint
ALTER TABLE "dentist" ALTER COLUMN "member_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "user_id" text;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "link_code" text;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "link_token" uuid DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "visit" ADD COLUMN IF NOT EXISTS "end_time" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'visit_stock_item_visit_id_visit_id_fk') THEN ALTER TABLE "visit_stock_item" ADD CONSTRAINT "visit_stock_item_visit_id_visit_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visit"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'visit_stock_item_stock_item_id_stock_item_id_fk') THEN ALTER TABLE "visit_stock_item" ADD CONSTRAINT "visit_stock_item_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'visit_stock_item_organization_id_organization_id_fk') THEN ALTER TABLE "visit_stock_item" ADD CONSTRAINT "visit_stock_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "visit_stock_item_visit_idx" ON "visit_stock_item" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "visit_stock_item_org_idx" ON "visit_stock_item" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "visit_stock_item_stock_idx" ON "visit_stock_item" USING btree ("stock_item_id");--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dentist_member_id_member_id_fk') THEN ALTER TABLE "dentist" ADD CONSTRAINT "dentist_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE set null ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patient_user_id_user_id_fk') THEN ALTER TABLE "patient" ADD CONSTRAINT "patient_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; END IF; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_user_id_idx" ON "patient" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_link_code_idx" ON "patient" USING btree ("link_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_link_token_idx" ON "patient" USING btree ("link_token");--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patient_link_code_unique') THEN ALTER TABLE "patient" ADD CONSTRAINT "patient_link_code_unique" UNIQUE("link_code"); END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patient_link_token_unique') THEN ALTER TABLE "patient" ADD CONSTRAINT "patient_link_token_unique" UNIQUE("link_token"); END IF; END $$;
