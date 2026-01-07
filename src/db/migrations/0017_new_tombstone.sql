-- Add columns as nullable first
ALTER TABLE "payment" ADD COLUMN "organization_id" text;--> statement-breakpoint
ALTER TABLE "payment" ADD COLUMN "payment_number" integer;--> statement-breakpoint

-- Backfill organization_id from the invoice's organization_id
UPDATE "payment" p
SET "organization_id" = i."organization_id"
FROM "invoice" i
WHERE p."invoice_id" = i."id";--> statement-breakpoint

-- Backfill payment_number with sequential numbers per organization
WITH numbered_payments AS (
  SELECT p.id, ROW_NUMBER() OVER (
    PARTITION BY i.organization_id 
    ORDER BY p.received_at ASC, p.created_at ASC
  ) as row_num
  FROM payment p
  JOIN invoice i ON p.invoice_id = i.id
)
UPDATE payment p
SET payment_number = np.row_num
FROM numbered_payments np
WHERE p.id = np.id;--> statement-breakpoint

-- Now make columns NOT NULL
ALTER TABLE "payment" ALTER COLUMN "organization_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payment" ALTER COLUMN "payment_number" SET NOT NULL;--> statement-breakpoint

-- Add constraints and indexes
ALTER TABLE "payment" ADD CONSTRAINT "payment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_organization_idx" ON "payment" USING btree ("organization_id");
