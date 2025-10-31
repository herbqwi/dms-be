import { relations } from 'drizzle-orm';
import { boolean, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { clinic } from './clinics.schema';
import { timestamps } from './helpers';

export const branch = pgTable(
  'branch',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    city: text('city'),
    state: text('state'),
    postalCode: text('postal_code'),
    country: text('country'),
    isMain: boolean('is_main').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinic.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('branch_clinic_idx').on(table.clinicId),
    unique('branch_clinic_name_unique').on(table.clinicId, table.name),
    unique('branch_clinic_code_unique').on(table.clinicId, table.code),
  ]
);

export const branchRelations = relations(branch, ({ one }) => ({
  clinic: one(clinic, {
    fields: [branch.clinicId],
    references: [clinic.id],
  }),
}));

export type Branch = typeof branch.$inferSelect;
export type NewBranch = typeof branch.$inferInsert;
