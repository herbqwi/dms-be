import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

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
    commissionRate: integer('commission_rate').notNull().default(100),
    deletedAt: timestamp('deleted_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('dentist_organization_idx').on(table.organizationId),
    index('dentist_user_idx').on(table.userId),
    index('dentist_deleted_at_idx').on(table.deletedAt),
  ]
);

export type Dentist = typeof dentist.$inferSelect;
export type NewDentist = typeof dentist.$inferInsert;
