import { boolean, index, integer, numeric, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';

export const treatment = pgTable(
  'treatment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    code: text('code'),
    description: text('description'),
    color: text('color').notNull(),
    price: numeric('price', { precision: 30, scale: 12 }).notNull().default('0'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    index('treatment_organization_idx').on(table.organizationId),
    index('treatment_active_idx').on(table.isActive),
    index('treatment_sort_order_idx').on(table.sortOrder),
    unique('treatment_organization_name_unique').on(table.organizationId, table.name),
    unique('treatment_organization_code_unique').on(table.organizationId, table.code),
  ]
);

export type Treatment = typeof treatment.$inferSelect;
export type NewTreatment = typeof treatment.$inferInsert;
