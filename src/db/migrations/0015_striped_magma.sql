-- Clean up orphaned references before adding foreign keys
DELETE FROM "appointment"
WHERE NOT EXISTS (
  SELECT 1 FROM "patient" WHERE "patient"."id" = "appointment"."patient_id"
);--> statement-breakpoint
DELETE FROM "appointment"
WHERE NOT EXISTS (
  SELECT 1 FROM "dentist" WHERE "dentist"."id" = "appointment"."dentist_id"
);--> statement-breakpoint
DELETE FROM "treatment_plan"
WHERE NOT EXISTS (
  SELECT 1 FROM "patient" WHERE "patient"."id" = "treatment_plan"."patient_id"
);--> statement-breakpoint
DELETE FROM "treatment_plan"
WHERE NOT EXISTS (
  SELECT 1 FROM "dentist" WHERE "dentist"."id" = "treatment_plan"."dentist_id"
);--> statement-breakpoint
DELETE FROM "invoice"
WHERE NOT EXISTS (
  SELECT 1 FROM "patient" WHERE "patient"."id" = "invoice"."patient_id"
);--> statement-breakpoint
UPDATE "appointment"
SET "treatment_plan_id" = NULL
WHERE "treatment_plan_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "treatment_plan" WHERE "treatment_plan"."id" = "appointment"."treatment_plan_id"
  );--> statement-breakpoint
UPDATE "invoice"
SET "treatment_plan_id" = NULL
WHERE "treatment_plan_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "treatment_plan" WHERE "treatment_plan"."id" = "invoice"."treatment_plan_id"
  );--> statement-breakpoint
UPDATE "appointment"
SET "branch_id" = NULL
WHERE "branch_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "branch" WHERE "branch"."id" = "appointment"."branch_id"
  );--> statement-breakpoint
UPDATE "patient"
SET "primary_dentist_id" = NULL
WHERE "primary_dentist_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "dentist" WHERE "dentist"."id" = "patient"."primary_dentist_id"
  );--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_dentist_id_dentist_id_fk" FOREIGN KEY ("dentist_id") REFERENCES "public"."dentist"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_treatment_plan_id_treatment_plan_id_fk" FOREIGN KEY ("treatment_plan_id") REFERENCES "public"."treatment_plan"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_treatment_plan_id_treatment_plan_id_fk" FOREIGN KEY ("treatment_plan_id") REFERENCES "public"."treatment_plan"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient" ADD CONSTRAINT "patient_primary_dentist_id_dentist_id_fk" FOREIGN KEY ("primary_dentist_id") REFERENCES "public"."dentist"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plan" ADD CONSTRAINT "treatment_plan_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plan" ADD CONSTRAINT "treatment_plan_dentist_id_dentist_id_fk" FOREIGN KEY ("dentist_id") REFERENCES "public"."dentist"("id") ON DELETE restrict ON UPDATE no action;
