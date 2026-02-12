import { z } from '@hono/zod-openapi';

import { createPaginatedResponseSchema, timestampsSchema } from '../../../lib/schema-helpers';

export const notificationTypeSchema = z.enum([
  'invoice_created',
  'payment_received',
  'first_patient',
  'visit_assigned',
  'permission_changed',
  'export_ready',
]);

export const notificationResponseSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  organizationId: z.string(),
  type: notificationTypeSchema,
  titleKey: z.string(),
  descriptionKey: z.string(),
  metadata: z.record(z.string(), z.union([z.string(), z.number()])).nullable(),
  isRead: z.boolean(),
  ...timestampsSchema,
});

export const notificationListResponseSchema = createPaginatedResponseSchema(
  notificationResponseSchema
).extend({
  unreadCount: z.number().int().min(0),
});

export const unreadCountResponseSchema = z.object({
  count: z.number().int().min(0),
});

export const markAsReadResponseSchema = z.object({
  success: z.boolean(),
});

export type NotificationType = z.infer<typeof notificationTypeSchema>;
export type NotificationResponse = z.infer<typeof notificationResponseSchema>;
export type NotificationListResponse = z.infer<typeof notificationListResponseSchema>;
export type UnreadCountResponse = z.infer<typeof unreadCountResponseSchema>;
