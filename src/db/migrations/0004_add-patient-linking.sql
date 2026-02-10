ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "user_id" text REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "link_code" text;--> statement-breakpoint
ALTER TABLE "patient" ADD COLUMN IF NOT EXISTS "link_token" uuid DEFAULT gen_random_uuid();--> statement-breakpoint

UPDATE "patient" SET
  "link_code" = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  "link_token" = gen_random_uuid()
WHERE "link_code" IS NULL;--> statement-breakpoint

ALTER TABLE "patient" ALTER COLUMN "link_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "patient" ALTER COLUMN "link_token" SET NOT NULL;--> statement-breakpoint

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patient_link_code_unique') THEN
    ALTER TABLE "patient" ADD CONSTRAINT "patient_link_code_unique" UNIQUE("link_code");
  END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'patient_link_token_unique') THEN
    ALTER TABLE "patient" ADD CONSTRAINT "patient_link_token_unique" UNIQUE("link_token");
  END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "patient_user_id_idx" ON "patient" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_link_code_idx" ON "patient" USING btree ("link_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patient_link_token_idx" ON "patient" USING btree ("link_token");
