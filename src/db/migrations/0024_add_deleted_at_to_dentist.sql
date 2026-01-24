ALTER TABLE "dentist" ADD COLUMN "deleted_at" TIMESTAMP WITH TIME ZONE;
CREATE INDEX "dentist_deleted_at_idx" ON "dentist" ("deleted_at");
