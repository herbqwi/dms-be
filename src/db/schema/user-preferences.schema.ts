import { jsonb, pgTable, text } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
import { timestamps } from './helpers';

export interface TableColumnPreference {
  columnId: string;
  visible: boolean;
}

export interface TablePreference {
  columnOrder: TableColumnPreference[];
}

export interface TablePreferences {
  [tableId: string]: TablePreference;
}

export const userPreferences = pgTable('user_preferences', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  language: text('language').notNull().default('ar'),
  fontSize: text('font_size').notNull().default('medium'),
  primaryColor: text('primary_color').notNull().default('#2e6acd'),
  theme: text('theme').notNull().default('light'),
  starredColors: jsonb('starred_colors').$type<string[]>().notNull().default([]),
  tablePreferences: jsonb('table_preferences').$type<TablePreferences>().notNull().default({}),
  ...timestamps,
});

export type UserPreferences = typeof userPreferences.$inferSelect;
export type NewUserPreferences = typeof userPreferences.$inferInsert;
