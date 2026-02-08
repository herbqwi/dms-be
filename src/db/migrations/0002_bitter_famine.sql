ALTER TABLE "dentist" ADD COLUMN "color" text DEFAULT '#4f46e5' NOT NULL;--> statement-breakpoint
UPDATE "dentist" SET "color" = (
  CASE (floor(random() * 10)::int)
    WHEN 0 THEN '#4f46e5'
    WHEN 1 THEN '#059669'
    WHEN 2 THEN '#d97706'
    WHEN 3 THEN '#dc2626'
    WHEN 4 THEN '#7c3aed'
    WHEN 5 THEN '#0891b2'
    WHEN 6 THEN '#be185d'
    WHEN 7 THEN '#16a34a'
    WHEN 8 THEN '#ea580c'
    WHEN 9 THEN '#2563eb'
  END
);