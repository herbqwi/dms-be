import { sql } from 'drizzle-orm';
import { numeric, timestamp } from 'drizzle-orm/pg-core';

export const monetaryNumeric = (name: string) =>
  numeric(name, { precision: 30, scale: 12 }).$type<number>().notNull().default(sql`0`);

export const timestamps = {
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const timestampsOptional = {
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date()),
};
