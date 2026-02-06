import { boolean, date, index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { dentist } from './dentists.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';

export const genderEnum = pgEnum('gender', ['male', 'female', 'other']);

export const patient = pgTable(
  'patient',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customId: text('custom_id'),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    dateOfBirth: date('date_of_birth'),
    gender: genderEnum('gender'),
    email: text('email'),
    phone: text('phone'),
    address: text('address'),
    city: text('city'),
    state: text('state'),
    postalCode: text('postal_code'),
    country: text('country'),
    photoUrl: text('photo_url'),
    notes: text('notes'),
    primaryDentistId: uuid('primary_dentist_id').references(() => dentist.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    index('patient_organization_idx').on(table.organizationId),
    index('patient_primary_dentist_idx').on(table.primaryDentistId),
    index('patient_name_idx').on(table.firstName, table.lastName),
    unique('patient_organization_custom_id_unique').on(table.organizationId, table.customId),
  ]
);

export type Patient = typeof patient.$inferSelect;
export type NewPatient = typeof patient.$inferInsert;
