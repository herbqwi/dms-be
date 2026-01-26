-- Add procedureId column to appointment table
-- This creates a direct link between appointments and treatment procedures
ALTER TABLE "appointment" ADD COLUMN "procedure_id" uuid;

-- Add foreign key constraint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_procedure_id_treatment_procedure_id_fk" 
  FOREIGN KEY ("procedure_id") REFERENCES "treatment_procedure"("id") ON DELETE SET NULL;

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS "appointment_procedure_idx" ON "appointment" ("procedure_id");
