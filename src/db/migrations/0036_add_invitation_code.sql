ALTER TABLE "user" ADD COLUMN "invitation_code" text;--> statement-breakpoint

CREATE OR REPLACE FUNCTION generate_invitation_code() RETURNS text AS $$
DECLARE
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
BEGIN
  FOR i IN 1..6 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

UPDATE "user" SET "invitation_code" = generate_invitation_code() WHERE "invitation_code" IS NULL;--> statement-breakpoint

DO $$
DECLARE
  duplicate_count integer;
BEGIN
  LOOP
    SELECT COUNT(*) INTO duplicate_count
    FROM (
      SELECT "invitation_code"
      FROM "user"
      GROUP BY "invitation_code"
      HAVING COUNT(*) > 1
    ) duplicates;

    EXIT WHEN duplicate_count = 0;

    UPDATE "user" u
    SET "invitation_code" = generate_invitation_code()
    WHERE u.id IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY "invitation_code" ORDER BY id) as rn
        FROM "user"
      ) ranked
      WHERE rn > 1
    );
  END LOOP;
END $$;--> statement-breakpoint

ALTER TABLE "user" ADD CONSTRAINT "user_invitation_code_unique" UNIQUE("invitation_code");--> statement-breakpoint

DROP FUNCTION generate_invitation_code();
