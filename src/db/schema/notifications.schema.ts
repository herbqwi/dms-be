import { boolean, index, jsonb, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';

export const notificationTypeEnum = pgEnum('notification_type', [
  'invoice_created',
  'payment_received',
  'first_patient',
  'appointment_assigned',
  'permission_changed',
  'export_ready',
]);

export const notification = pgTable(
  'notification',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    type: notificationTypeEnum('type').notNull(),
    titleKey: text('title_key').notNull(),
    descriptionKey: text('description_key').notNull(),
    metadata: jsonb('metadata').$type<Record<string, string | number>>(),
    isRead: boolean('is_read').notNull().default(false),
    ...timestamps,
  },
  (table) => [
    index('notification_user_org_created_idx').on(
      table.userId,
      table.organizationId,
      table.createdAt
    ),
    index('notification_user_org_read_created_idx').on(
      table.userId,
      table.organizationId,
      table.isRead,
      table.createdAt
    ),
  ]
);

export type Notification = typeof notification.$inferSelect;
export type NewNotification = typeof notification.$inferInsert;
export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];
