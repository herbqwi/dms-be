import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';

export const dentist = pgTable(
  'dentist',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    licenseNumber: text('license_number'),
    specialization: text('specialization'),
    phone: text('phone'),
    bio: text('bio'),
    ...timestamps,
  },
  (table) => [
    index('dentist_organization_idx').on(table.organizationId),
    index('dentist_user_idx').on(table.userId),
  ]
);

export type Dentist = typeof dentist.$inferSelect;
export type NewDentist = typeof dentist.$inferInsert;
