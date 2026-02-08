import { index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { organization, user } from './index';

export const ownershipTransferOtp = pgTable(
  'ownership_transfer_otp',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    currentOwnerId: text('current_owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    newOwnerId: text('new_owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    otpHash: text('otp_hash').notNull(),
    expiresAt: timestamp('expires_at', { mode: 'date', withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ownership_transfer_otp_org_idx').on(table.organizationId),
    index('ownership_transfer_otp_owner_idx').on(table.currentOwnerId),
  ]
);

export type OwnershipTransferOtp = typeof ownershipTransferOtp.$inferSelect;
export type NewOwnershipTransferOtp = typeof ownershipTransferOtp.$inferInsert;
