import { boolean, date, index, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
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
    primaryDentistId: uuid('primary_dentist_id').references(() => dentist.id, {
      onDelete: 'set null',
    }),
    isActive: boolean('is_active').notNull().default(true),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    linkCode: text('link_code').notNull().unique(),
    linkToken: uuid('link_token').notNull().defaultRandom().unique(),
    ...timestamps,
  },
  (table) => [
    index('patient_org_active_created_idx').on(
      table.organizationId,
      table.isActive,
      table.createdAt
    ),
    index('patient_primary_dentist_idx').on(table.primaryDentistId),
    unique('patient_organization_custom_id_unique').on(table.organizationId, table.customId),
    index('patient_user_id_idx').on(table.userId),
    index('patient_link_code_idx').on(table.linkCode),
    index('patient_link_token_idx').on(table.linkToken),
  ]
);

export type Patient = typeof patient.$inferSelect;
export type NewPatient = typeof patient.$inferInsert;
