ALTER TABLE "dentist" ALTER COLUMN "commission_rate" SET DEFAULT 0;

ALTER TABLE "payment_distribution" ALTER COLUMN "dentist_share" TYPE real;
ALTER TABLE "payment_distribution" ALTER COLUMN "clinic_share" TYPE real;
