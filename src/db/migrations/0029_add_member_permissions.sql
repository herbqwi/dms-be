CREATE TABLE IF NOT EXISTS "member_permission" (
  "id" text PRIMARY KEY NOT NULL,
  "member_id" text NOT NULL REFERENCES "member"("id") ON DELETE CASCADE,
  "permission_id" text NOT NULL REFERENCES "permission"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "member_permission_unique" UNIQUE ("member_id", "permission_id")
);

CREATE INDEX IF NOT EXISTS "member_permission_member_idx" ON "member_permission" ("member_id");
