ALTER TYPE "public"."visit_status" ADD VALUE 'confirmed' BEFORE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."visit_status" ADD VALUE 'no_show';--> statement-breakpoint
ALTER TYPE "public"."visit_status" ADD VALUE 'late';--> statement-breakpoint
DROP TABLE "appointment" CASCADE;--> statement-breakpoint
ALTER TABLE "notification" ALTER COLUMN "type" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."notification_type";--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('invoice_created', 'payment_received', 'first_patient', 'visit_assigned', 'permission_changed', 'export_ready');--> statement-breakpoint
ALTER TABLE "notification" ALTER COLUMN "type" SET DATA TYPE "public"."notification_type" USING "type"::"public"."notification_type";--> statement-breakpoint
DROP TYPE "public"."appointment_status";