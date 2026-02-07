import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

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
    index('dentist_org_active_idx')
      .on(table.organizationId)
      .where(sql`${table.deletedAt} IS NULL`),
    unique('dentist_user_org_unique').on(table.userId, table.organizationId),
    check(
      'dentist_commission_rate_check',
      sql`${table.commissionRate} >= 0 AND ${table.commissionRate} <= 100`
    ),
  ]
);

export type Dentist = typeof dentist.$inferSelect;
export type NewDentist = typeof dentist.$inferInsert;
