-- Add active status to patients
ALTER TABLE "patient" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
