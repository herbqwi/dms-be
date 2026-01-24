CREATE TABLE payment_distribution (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payment(id) ON DELETE CASCADE,
    dentist_id UUID NOT NULL REFERENCES dentist(id) ON DELETE CASCADE,
    procedure_id UUID REFERENCES treatment_procedure(id) ON DELETE SET NULL,
    amount INTEGER NOT NULL,
    commission_rate INTEGER NOT NULL,
    dentist_share INTEGER NOT NULL,
    clinic_share INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX payment_distribution_payment_idx ON payment_distribution(payment_id);
CREATE INDEX payment_distribution_dentist_idx ON payment_distribution(dentist_id);
