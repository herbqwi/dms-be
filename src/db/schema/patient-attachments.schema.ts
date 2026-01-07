import { index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';

export const patientAttachment = pgTable(
  'patient_attachment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    filename: text('filename').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    thumbnailKey: text('thumbnail_key'),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('patient_attachment_patient_idx').on(table.patientId),
    index('patient_attachment_organization_idx').on(table.organizationId),
  ]
);

export type PatientAttachment = typeof patientAttachment.$inferSelect;
export type NewPatientAttachment = typeof patientAttachment.$inferInsert;
