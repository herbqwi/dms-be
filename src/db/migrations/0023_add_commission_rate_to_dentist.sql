ALTER TABLE dentist ADD COLUMN commission_rate INTEGER NOT NULL DEFAULT 100;
ALTER TABLE dentist ADD CONSTRAINT dentist_commission_rate_check CHECK (commission_rate >= 0 AND commission_rate <= 100);
