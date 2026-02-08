DO $$ BEGIN
  CREATE TYPE "public"."danger_level" AS ENUM('danger', 'normal');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "allergy" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "danger_level" "danger_level" DEFAULT 'normal' NOT NULL,
  "organization_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "allergy_org_name_unique" UNIQUE("organization_id", "name")
);

CREATE TABLE IF NOT EXISTS "patient_allergy" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "patient_id" uuid NOT NULL,
  "allergy_id" uuid NOT NULL,
  "organization_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "patient_allergy_unique" UNIQUE("patient_id", "allergy_id")
);

DO $$ BEGIN
  ALTER TABLE "allergy" ADD CONSTRAINT "allergy_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "patient_allergy" ADD CONSTRAINT "patient_allergy_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "patient_allergy" ADD CONSTRAINT "patient_allergy_allergy_id_allergy_id_fk" FOREIGN KEY ("allergy_id") REFERENCES "public"."allergy"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "patient_allergy" ADD CONSTRAINT "patient_allergy_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "allergy_org_idx" ON "allergy" USING btree ("organization_id");
CREATE INDEX IF NOT EXISTS "patient_allergy_patient_idx" ON "patient_allergy" USING btree ("patient_id");
CREATE INDEX IF NOT EXISTS "patient_allergy_allergy_idx" ON "patient_allergy" USING btree ("allergy_id");
CREATE INDEX IF NOT EXISTS "patient_allergy_org_idx" ON "patient_allergy" USING btree ("organization_id");
