import { boolean, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';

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
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('branch_organization_idx').on(table.organizationId),
    unique('branch_organization_name_unique').on(table.organizationId, table.name),
    unique('branch_organization_code_unique').on(table.organizationId, table.code),
  ]
);

export type Branch = typeof branch.$inferSelect;
export type NewBranch = typeof branch.$inferInsert;
