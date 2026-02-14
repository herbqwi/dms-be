import { sql } from 'drizzle-orm';

import { patient, visit } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';
import type { FilterRegistry } from '../../../lib/filters';
import type { PatientStatus } from './patients.schema';

export { ensureOrganizationAccess };

export const checkPatientAccess = createAccessChecker('Patient', async (db, patientId) =>
  db.query.patient.findFirst({
    where: (p, { and, eq }) => and(eq(p.id, patientId), eq(p.isActive, true)),
    columns: { id: true, organizationId: true },
  })
);

export const handlePatientDuplicateError = (error: unknown): never => {
  const errorObj = error as { cause?: { code?: string; constraint_name?: string } };
  const isUniqueViolation =
    errorObj?.cause?.code === '23505' ||
    errorObj?.cause?.constraint_name === 'patient_organization_custom_id_unique' ||
    String(error).includes('patient_organization_custom_id_unique') ||
    String(error).includes('23505');

  if (isUniqueViolation) {
    throw new ConflictException(
      'A patient with this custom ID already exists in this organization'
    );
  }
  throw error;
};

export const calculateAge = (dateOfBirth: Date | string | null): number | null => {
  if (!dateOfBirth) return null;

  const today = new Date();
  const birthDate = dateOfBirth instanceof Date ? dateOfBirth : new Date(dateOfBirth);
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};

const lastVisitStatusExpr = sql<PatientStatus>`(
  SELECT ${visit.status} FROM ${visit}
  WHERE ${visit.patientId} = ${patient.id}
  ORDER BY ${visit.createdAt} DESC
  LIMIT 1
)`;

export const dashboardStatusExpr = sql<PatientStatus>`(
  CASE
    WHEN ${patient.isActive} = false THEN 'inactive'
    WHEN ${lastVisitStatusExpr} = 'completed' THEN 'completed'
    WHEN ${lastVisitStatusExpr} IN ('draft', 'scheduled') THEN 'followUp'
    WHEN ${lastVisitStatusExpr} = 'in_progress' THEN 'active'
    ELSE 'inactive'
  END
)`;

export const lastVisitAtExpr = sql<Date | null>`(
  SELECT COALESCE(${visit.scheduledAt}, ${visit.createdAt}) FROM ${visit}
  WHERE ${visit.patientId} = ${patient.id}
    AND ${visit.status} = 'completed'
  ORDER BY COALESCE(${visit.scheduledAt}, ${visit.createdAt}) DESC
  LIMIT 1
)`;

export const totalPaidExpr = sql<number>`COALESCE((
  SELECT SUM(p.amount) FROM payment p
  INNER JOIN invoice i ON i.id = p.invoice_id
  WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
), 0)::integer`;

export const totalInvoicedExpr = sql<number>`COALESCE((
  SELECT SUM(i.total_amount) FROM invoice i
  WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
), 0)::integer`;

export const totalUnpaidExpr = sql<number>`(${totalInvoicedExpr} - ${totalPaidExpr})`;

export const PATIENT_FILTER_REGISTRY: FilterRegistry = {
  firstName: { type: 'text', column: patient.firstName, searchable: true, sortable: true },
  lastName: { type: 'text', column: patient.lastName, searchable: true, sortable: true },
  email: { type: 'text', column: patient.email, searchable: true },
  phone: { type: 'text', column: patient.phone, searchable: true, sortable: true },
  customId: { type: 'text', column: patient.customId, searchable: true },
  isActive: { type: 'boolean', column: patient.isActive },
  gender: { type: 'enum', column: patient.gender, enumValues: ['male', 'female', 'other'] },
  primaryDentistId: { type: 'uuid', column: patient.primaryDentistId },
  dateOfBirth: { type: 'date', column: patient.dateOfBirth },
  city: { type: 'text', column: patient.city },
  country: { type: 'text', column: patient.country },
  createdAt: { type: 'date', column: patient.createdAt, sortable: true },
  status: {
    type: 'enum',
    column: dashboardStatusExpr,
    enumValues: ['active', 'followUp', 'completed', 'inactive'],
    sortable: true,
  },
  totalPaid: { type: 'number', column: totalPaidExpr, sortable: true },
  totalUnpaid: { type: 'number', column: totalUnpaidExpr, sortable: true },
  totalInvoiced: { type: 'number', column: totalInvoicedExpr, sortable: true },
  lastVisitAt: { type: 'date', column: lastVisitAtExpr, sortable: true },
};
