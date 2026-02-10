import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  conflictErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createTextIdParamSchema, createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  assignPermissionsSchema,
  createRoleSchema,
  groupedPermissionsResponseSchema,
  memberPermissionsResponseSchema,
  myPermissionsResponseSchema,
  permissionListResponseSchema,
  roleListResponseSchema,
  roleQuerySchema,
  roleWithPermissionsSchema,
  setMemberPermissionsSchema,
  updateRoleSchema,
} from './roles.schema';

const tags = ['Roles'];

export const createRoleRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new role',
  description: 'Creates a new custom role for the active organization',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createRoleSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Role created successfully',
      content: {
        'application/json': {
          schema: roleWithPermissionsSchema,
        },
      },
    },
    400: {
      description: 'Bad request - validation error or no active organization',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    409: {
      description: 'Role with this name already exists',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getRolesRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List roles',
  description: 'Retrieves a paginated list of roles (system and custom) for the organization',
  request: {
    query: paginationQuerySchema.extend(roleQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of roles',
      content: {
        'application/json': {
          schema: roleListResponseSchema,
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

export const getRoleRoute = createRoute({
  method: 'get',
  path: '/{roleId}',
  tags,
  summary: 'Get role details',
  description: 'Retrieves details of a specific role including its permissions',
  request: {
    params: createUuidParamSchema('roleId'),
  },
  responses: {
    200: {
      description: 'Role details with permissions',
      content: {
        'application/json': {
          schema: roleWithPermissionsSchema,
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
    404: {
      description: 'Role not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateRoleRoute = createRoute({
  method: 'patch',
  path: '/{roleId}',
  tags,
  summary: 'Update role',
  description: 'Updates an existing custom role (system roles cannot be modified)',
  request: {
    params: createUuidParamSchema('roleId'),
    body: {
      content: {
        'application/json': {
          schema: updateRoleSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Role updated successfully',
      content: {
        'application/json': {
          schema: roleWithPermissionsSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Cannot modify system role',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Role not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
    409: {
      description: 'Role with this name already exists',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteRoleRoute = createRoute({
  method: 'delete',
  path: '/{roleId}',
  tags,
  summary: 'Delete role',
  description: 'Deletes a custom role (system roles cannot be deleted)',
  request: {
    params: createUuidParamSchema('roleId'),
  },
  responses: {
    204: {
      description: 'Role deleted successfully',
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
      description: 'Cannot delete system role',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Role not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const setRolePermissionsRoute = createRoute({
  method: 'put',
  path: '/{roleId}/permissions',
  tags,
  summary: 'Set role permissions',
  description: 'Replaces all permissions for a custom role',
  request: {
    params: createUuidParamSchema('roleId'),
    body: {
      content: {
        'application/json': {
          schema: assignPermissionsSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Permissions updated successfully',
      content: {
        'application/json': {
          schema: roleWithPermissionsSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Cannot modify system role',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Role not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getPermissionsRoute = createRoute({
  method: 'get',
  path: '/permissions',
  tags,
  summary: 'List all permissions',
  description: 'Retrieves a list of all available permissions in the system',
  request: {
    query: paginationQuerySchema,
  },
  responses: {
    200: {
      description: 'List of permissions',
      content: {
        'application/json': {
          schema: permissionListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMyPermissionsRoute = createRoute({
  method: 'get',
  path: '/me/permissions',
  tags,
  summary: 'Get current user permissions',
  description:
    'Retrieves the permissions of the currently authenticated user for the active organization',
  responses: {
    200: {
      description: 'User permissions',
      content: {
        'application/json': {
          schema: myPermissionsResponseSchema,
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

export const getGroupedPermissionsRoute = createRoute({
  method: 'get',
  path: '/permissions/grouped',
  tags,
  summary: 'Get permissions grouped by resource',
  description: 'Retrieves all permissions organized by resource category',
  responses: {
    200: {
      description: 'Grouped permissions',
      content: {
        'application/json': {
          schema: groupedPermissionsResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMemberPermissionsRoute = createRoute({
  method: 'get',
  path: '/members/{memberId}/permissions',
  tags,
  summary: 'Get member permissions',
  description: "Retrieves a member's effective permissions and custom override status",
  request: {
    params: createTextIdParamSchema('memberId'),
  },
  responses: {
    200: {
      description: 'Member permissions',
      content: {
        'application/json': {
          schema: memberPermissionsResponseSchema,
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
    404: {
      description: 'Member not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const setMemberPermissionsRoute = createRoute({
  method: 'put',
  path: '/members/{memberId}/permissions',
  tags,
  summary: 'Set member permissions',
  description: 'Sets custom permissions for a member (overrides role permissions)',
  request: {
    params: createTextIdParamSchema('memberId'),
    body: {
      content: {
        'application/json': {
          schema: setMemberPermissionsSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Member permissions updated',
      content: {
        'application/json': {
          schema: memberPermissionsResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Cannot modify owner permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Member not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const resetMemberPermissionsRoute = createRoute({
  method: 'delete',
  path: '/members/{memberId}/permissions',
  tags,
  summary: 'Reset member permissions',
  description: 'Removes custom permissions and reverts to role defaults',
  request: {
    params: createTextIdParamSchema('memberId'),
  },
  responses: {
    200: {
      description: 'Permissions reset to role defaults',
      content: {
        'application/json': {
          schema: memberPermissionsResponseSchema,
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
    404: {
      description: 'Member not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
