ALTER TABLE "treatment_plan" ADD COLUMN "branch_id" uuid;--> statement-breakpoint
ALTER TABLE "treatment_plan" ADD CONSTRAINT "treatment_plan_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "treatment_plan_branch_idx" ON "treatment_plan" USING btree ("branch_id");