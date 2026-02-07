DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'export_entity_type') THEN
        CREATE TYPE "public"."export_entity_type" AS ENUM('payments', 'invoices');
    END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'export_file_format') THEN
        CREATE TYPE "public"."export_file_format" AS ENUM('csv', 'xlsx');
    END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'export_job_status') THEN
        CREATE TYPE "public"."export_job_status" AS ENUM('pending', 'processing', 'completed', 'failed', 'cancelled');
    END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'export_duration') THEN
        CREATE TYPE "public"."export_duration" AS ENUM('last_day', 'last_week', 'last_month', 'last_year', 'all_time');
    END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type')
       AND NOT EXISTS (
           SELECT 1
           FROM pg_enum e
           INNER JOIN pg_type t ON t.oid = e.enumtypid
           WHERE t.typname = 'notification_type' AND e.enumlabel = 'permission_changed'
       ) THEN
        ALTER TYPE "notification_type" ADD VALUE 'permission_changed';
    END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type')
       AND NOT EXISTS (
           SELECT 1
           FROM pg_enum e
           INNER JOIN pg_type t ON t.oid = e.enumtypid
           WHERE t.typname = 'notification_type' AND e.enumlabel = 'export_ready'
       ) THEN
        ALTER TYPE "notification_type" ADD VALUE 'export_ready';
    END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "export_job" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "organization_id" text NOT NULL,
    "created_by_user_id" text NOT NULL,
    "entity_type" "export_entity_type" NOT NULL,
    "format" "export_file_format" NOT NULL,
    "status" "export_job_status" DEFAULT 'pending' NOT NULL,
    "duration" "export_duration" NOT NULL,
    "branch_id" uuid,
    "file_name" text,
    "file_relative_path" text,
    "file_size_bytes" integer,
    "row_count" integer DEFAULT 0 NOT NULL,
    "error_message" text,
    "started_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "export_job" ADD CONSTRAINT "export_job_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "export_job" ADD CONSTRAINT "export_job_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "export_job" ADD CONSTRAINT "export_job_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_job_org_created_at_idx" ON "export_job" USING btree ("organization_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_job_org_status_idx" ON "export_job" USING btree ("organization_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_job_created_by_user_idx" ON "export_job" USING btree ("created_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_job_branch_idx" ON "export_job" USING btree ("branch_id");
