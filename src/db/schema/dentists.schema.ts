import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { member } from './organization.schema';

export const dentist = pgTable(
  'dentist',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    memberId: text('member_id')
      .notNull()
      .references(() => member.id, { onDelete: 'cascade' }),
    licenseNumber: text('license_number'),
    specialization: text('specialization'),
    phone: text('phone'),
    bio: text('bio'),
    color: text('color').notNull().default('#4f46e5'),
    commissionRate: integer('commission_rate').notNull().default(0),
    deletedAt: timestamp('deleted_at', { mode: 'date', withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('dentist_member_active_idx')
      .on(table.memberId)
      .where(sql`${table.deletedAt} IS NULL`),
    unique('dentist_member_unique').on(table.memberId),
    check(
      'dentist_commission_rate_check',
      sql`${table.commissionRate} >= 0 AND ${table.commissionRate} <= 100`
    ),
  ]
);

export type Dentist = typeof dentist.$inferSelect;
export type NewDentist = typeof dentist.$inferInsert;
