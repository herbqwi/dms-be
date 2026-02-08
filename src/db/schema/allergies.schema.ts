import { index, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';

export const dangerLevelEnum = pgEnum('danger_level', ['danger', 'normal']);

export const allergy = pgTable(
  'allergy',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    dangerLevel: dangerLevelEnum('danger_level').notNull().default('normal'),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('allergy_org_idx').on(table.organizationId),
    unique('allergy_org_name_unique').on(table.organizationId, table.name),
  ]
);

export const patientAllergy = pgTable(
  'patient_allergy',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    allergyId: uuid('allergy_id')
      .notNull()
      .references(() => allergy.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('patient_allergy_patient_idx').on(table.patientId),
    index('patient_allergy_allergy_idx').on(table.allergyId),
    index('patient_allergy_org_idx').on(table.organizationId),
    unique('patient_allergy_unique').on(table.patientId, table.allergyId),
  ]
);

export type Allergy = typeof allergy.$inferSelect;
export type NewAllergy = typeof allergy.$inferInsert;
export type DangerLevel = (typeof dangerLevelEnum.enumValues)[number];

export type PatientAllergy = typeof patientAllergy.$inferSelect;
export type NewPatientAllergy = typeof patientAllergy.$inferInsert;
