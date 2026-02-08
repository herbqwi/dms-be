DROP INDEX IF EXISTS "appointment_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "appointment_patient_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "appointment_dentist_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "appointment_start_time_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "appointment_status_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "two_factor_user_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "dentist_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "dentist_user_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "dentist_deleted_at_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "expense_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "expense_branch_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "expense_category_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "expense_created_at_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invoice_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invoice_patient_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invoice_status_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invoice_org_number_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "payment_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "payment_received_at_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "notification_user_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "notification_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "notification_type_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "notification_is_read_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "notification_created_at_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invitation_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "invitation_inviter_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "member_user_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "patient_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "patient_name_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "member_permission_member_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "role_permission_role_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "branch_stock_item_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "stock_item_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "stock_item_category_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "stock_item_vendor_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "stock_item_name_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "treatment_plan_organization_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "treatment_plan_patient_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "treatment_plan_dentist_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "treatment_plan_status_idx";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "appointment_org_start_time_idx" ON "appointment" USING btree ("organization_id","start_time");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "appointment_org_dentist_start_idx" ON "appointment" USING btree ("organization_id","dentist_id","start_time");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "appointment_org_patient_idx" ON "appointment" USING btree ("organization_id","patient_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "appointment_org_status_idx" ON "appointment" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pending_account_deletion_user_idx" ON "pending_account_deletion" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "session_active_org_idx" ON "session" USING btree ("active_organization_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "session_expires_at_idx" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_status_idx" ON "subscription" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dentist_org_active_idx" ON "dentist" USING btree ("organization_id") WHERE "dentist"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_org_created_at_idx" ON "expense" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_org_category_idx" ON "expense" USING btree ("organization_id","category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_org_branch_idx" ON "expense" USING btree ("organization_id","branch_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_org_status_created_idx" ON "invoice" USING btree ("organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_org_patient_idx" ON "invoice" USING btree ("organization_id","patient_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_patient_status_idx" ON "invoice" USING btree ("patient_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_org_received_at_idx" ON "payment" USING btree ("organization_id","received_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_distribution_procedure_idx" ON "payment_distribution" USING btree ("procedure_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notification_user_org_created_idx" ON "notification" USING btree ("user_id","organization_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notification_user_org_read_created_idx" ON "notification" USING btree ("user_id","organization_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invitation_org_status_idx" ON "invitation" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_org_active_created_idx" ON "patient" USING btree ("organization_id","is_active","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_org_category_idx" ON "stock_item" USING btree ("organization_id","category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_item_org_name_idx" ON "stock_item" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_plan_org_patient_idx" ON "treatment_plan" USING btree ("organization_id","patient_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_plan_org_status_created_idx" ON "treatment_plan" USING btree ("organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_plan_org_dentist_idx" ON "treatment_plan" USING btree ("organization_id","dentist_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "treatment_plan_patient_created_idx" ON "treatment_plan" USING btree ("patient_id","created_at");--> statement-breakpoint
ALTER TABLE "invoice" DROP CONSTRAINT IF EXISTS "invoice_org_number_unique";--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_org_number_unique" UNIQUE("organization_id","invoice_number");--> statement-breakpoint
ALTER TABLE "stock_item" DROP CONSTRAINT IF EXISTS "stock_item_org_sku_unique";--> statement-breakpoint
ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_org_sku_unique" UNIQUE("organization_id","sku");--> statement-breakpoint
ALTER TABLE "dentist" DROP CONSTRAINT IF EXISTS "dentist_commission_rate_check";--> statement-breakpoint
ALTER TABLE "dentist" ADD CONSTRAINT "dentist_commission_rate_check" CHECK ("dentist"."commission_rate" >= 0 AND "dentist"."commission_rate" <= 100);--> statement-breakpoint
ALTER TABLE "expense" DROP CONSTRAINT IF EXISTS "expense_total_amount_check";--> statement-breakpoint
ALTER TABLE "expense" ADD CONSTRAINT "expense_total_amount_check" CHECK ("expense"."total_amount" >= 0);--> statement-breakpoint
ALTER TABLE "expense_item" DROP CONSTRAINT IF EXISTS "expense_item_quantity_check";--> statement-breakpoint
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_quantity_check" CHECK ("expense_item"."quantity" > 0);--> statement-breakpoint
ALTER TABLE "expense_item" DROP CONSTRAINT IF EXISTS "expense_item_unit_price_check";--> statement-breakpoint
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_unit_price_check" CHECK ("expense_item"."unit_price" >= 0);--> statement-breakpoint
ALTER TABLE "expense_item" DROP CONSTRAINT IF EXISTS "expense_item_total_price_check";--> statement-breakpoint
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_total_price_check" CHECK ("expense_item"."total_price" >= 0);--> statement-breakpoint
ALTER TABLE "invoice" DROP CONSTRAINT IF EXISTS "invoice_total_amount_check";--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_total_amount_check" CHECK ("invoice"."total_amount" >= 0);--> statement-breakpoint
ALTER TABLE "invoice" DROP CONSTRAINT IF EXISTS "invoice_paid_amount_check";--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_paid_amount_check" CHECK ("invoice"."paid_amount" >= 0);--> statement-breakpoint
ALTER TABLE "payment" DROP CONSTRAINT IF EXISTS "payment_amount_check";--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_amount_check" CHECK ("payment"."amount" > 0);--> statement-breakpoint
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_amount_check";--> statement-breakpoint
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_amount_check" CHECK ("payment_distribution"."amount" >= 0);--> statement-breakpoint
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_dentist_share_check";--> statement-breakpoint
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_dentist_share_check" CHECK ("payment_distribution"."dentist_share" >= 0);--> statement-breakpoint
ALTER TABLE "payment_distribution" DROP CONSTRAINT IF EXISTS "payment_dist_clinic_share_check";--> statement-breakpoint
ALTER TABLE "payment_distribution" ADD CONSTRAINT "payment_dist_clinic_share_check" CHECK ("payment_distribution"."clinic_share" >= 0);--> statement-breakpoint
ALTER TABLE "branch_stock" DROP CONSTRAINT IF EXISTS "branch_stock_quantity_check";--> statement-breakpoint
ALTER TABLE "branch_stock" ADD CONSTRAINT "branch_stock_quantity_check" CHECK ("branch_stock"."quantity" >= 0);--> statement-breakpoint
ALTER TABLE "stock_item" DROP CONSTRAINT IF EXISTS "stock_item_asset_value_check";--> statement-breakpoint
ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_asset_value_check" CHECK ("stock_item"."asset_value" >= 0);--> statement-breakpoint
ALTER TABLE "stock_item" DROP CONSTRAINT IF EXISTS "stock_item_low_stock_threshold_check";--> statement-breakpoint
ALTER TABLE "stock_item" ADD CONSTRAINT "stock_item_low_stock_threshold_check" CHECK ("stock_item"."low_stock_threshold" >= 0);--> statement-breakpoint
ALTER TABLE "treatment_plan" DROP CONSTRAINT IF EXISTS "treatment_plan_estimated_cost_check";--> statement-breakpoint
ALTER TABLE "treatment_plan" ADD CONSTRAINT "treatment_plan_estimated_cost_check" CHECK ("treatment_plan"."estimated_cost" >= 0);--> statement-breakpoint
ALTER TABLE "treatment_procedure" DROP CONSTRAINT IF EXISTS "treatment_procedure_cost_check";--> statement-breakpoint
ALTER TABLE "treatment_procedure" ADD CONSTRAINT "treatment_procedure_cost_check" CHECK ("treatment_procedure"."cost" >= 0);

