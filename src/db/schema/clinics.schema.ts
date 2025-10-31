import { relations } from 'drizzle-orm';
import { index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
import { branch } from './branches.schema';
import { timestamps } from './helpers';

export const clinic = pgTable(
  'clinic',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    phone: text('phone'),
    address: text('address'),
    logo: text('logo'),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('clinic_owner_idx').on(table.ownerId),
    unique('clinic_owner_name_unique').on(table.ownerId, table.name),
  ]
);

export const clinicMember = pgTable(
  'clinic_member',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinic.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    ...timestamps,
  },
  (table) => [
    unique('clinic_member_user_clinic_unique').on(table.userId, table.clinicId),
    index('clinic_member_user_idx').on(table.userId),
    index('clinic_member_clinic_idx').on(table.clinicId),
  ]
);

export const clinicRelations = relations(clinic, ({ one, many }) => ({
  owner: one(user, {
    fields: [clinic.ownerId],
    references: [user.id],
  }),
  members: many(clinicMember),
  branches: many(branch),
}));

export const clinicMemberRelations = relations(clinicMember, ({ one }) => ({
  clinic: one(clinic, {
    fields: [clinicMember.clinicId],
    references: [clinic.id],
  }),
  user: one(user, {
    fields: [clinicMember.userId],
    references: [user.id],
  }),
}));

export type Clinic = typeof clinic.$inferSelect;
export type NewClinic = typeof clinic.$inferInsert;
export type ClinicMember = typeof clinicMember.$inferSelect;
export type NewClinicMember = typeof clinicMember.$inferInsert;
