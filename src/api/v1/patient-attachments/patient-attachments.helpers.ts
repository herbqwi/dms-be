import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';

export { ensureOrganizationAccess };

export const checkPatientAttachmentAccess = createAccessChecker(
  'PatientAttachment',
  async (db, attachmentId) =>
    db.query.patientAttachment.findFirst({
      where: (a, { eq }) => eq(a.id, attachmentId),
      columns: { id: true, organizationId: true },
    })
);

export const checkPatientAccess = createAccessChecker('Patient', async (db, patientId) =>
  db.query.patient.findFirst({
    where: (p, { eq }) => eq(p.id, patientId),
    columns: { id: true, organizationId: true },
  })
);
