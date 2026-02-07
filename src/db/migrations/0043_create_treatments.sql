CREATE TABLE IF NOT EXISTS "treatment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"description" text,
	"color" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treatment_organization_name_unique" UNIQUE("organization_id","name"),
	CONSTRAINT "treatment_organization_code_unique" UNIQUE("organization_id","code"),
	CONSTRAINT "treatment_color_hex_check" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$'),
	CONSTRAINT "treatment_sort_order_non_negative_check" CHECK ("sort_order" >= 0)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "treatment" ADD CONSTRAINT "treatment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_organization_idx" ON "treatment" USING btree ("organization_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_active_idx" ON "treatment" USING btree ("is_active");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_sort_order_idx" ON "treatment" USING btree ("sort_order");
