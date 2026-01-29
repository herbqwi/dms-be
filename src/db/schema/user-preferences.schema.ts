import { json, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';

export const userPreferences = pgTable('user_preferences', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  language: text('language').notNull().default('en'),
  fontSize: text('font_size').notNull().default('medium'),
  primaryColor: text('primary_color').notNull().default('#3b82f6'),
  theme: text('theme').notNull().default('system'),
  starredColors: json('starred_colors').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' }).notNull().defaultNow(),
});

export type UserPreferences = typeof userPreferences.$inferSelect;
export type NewUserPreferences = typeof userPreferences.$inferInsert;
