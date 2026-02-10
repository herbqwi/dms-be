ALTER TABLE "visit"
ADD COLUMN IF NOT EXISTS "end_time" timestamp with time zone;
