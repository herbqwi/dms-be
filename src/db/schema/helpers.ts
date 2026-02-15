import { customType, timestamp } from 'drizzle-orm/pg-core';

const normalizeMonetaryValue = (value: string): string => {
  if (value === null || value === undefined) return '0';
  const str = String(value);
  if (str.includes('.')) {
    const trimmed = str.replace(/\.?0+$/, '');
    return trimmed === '' || trimmed === '-' ? '0' : trimmed;
  }
  return str;
};

export const monetary = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'numeric(30, 12)';
  },
  fromDriver: normalizeMonetaryValue,
});

export const monetaryMapper = {
  mapFromDriverValue: normalizeMonetaryValue,
};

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
