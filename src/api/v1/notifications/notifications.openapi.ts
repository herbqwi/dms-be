import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  markAsReadResponseSchema,
  notificationListResponseSchema,
  unreadCountResponseSchema,
} from './notifications.schema';

const tags = ['Notifications'];

export const getNotificationsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List notifications',
  description: 'Retrieves a paginated list of notifications for the current user',
  request: {
    query: paginationQuerySchema,
  },
  responses: {
    200: {
      description: 'List of notifications',
      content: {
        'application/json': {
          schema: notificationListResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getUnreadCountRoute = createRoute({
  method: 'get',
  path: '/unread-count',
  tags,
  summary: 'Get unread notification count',
  description: 'Returns the count of unread notifications for the current user',
  responses: {
    200: {
      description: 'Unread count',
      content: {
        'application/json': {
          schema: unreadCountResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const markAsReadRoute = createRoute({
  method: 'patch',
  path: '/{notificationId}/read',
  tags,
  summary: 'Mark notification as read',
  description: 'Marks a specific notification as read',
  request: {
    params: createUuidParamSchema('notificationId'),
  },
  responses: {
    200: {
      description: 'Notification marked as read',
      content: {
        'application/json': {
          schema: markAsReadResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Access denied',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Notification not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const markAllAsReadRoute = createRoute({
  method: 'post',
  path: '/mark-all-read',
  tags,
  summary: 'Mark all notifications as read',
  description: 'Marks all notifications for the current user as read',
  responses: {
    200: {
      description: 'All notifications marked as read',
      content: {
        'application/json': {
          schema: markAsReadResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
