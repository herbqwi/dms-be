import { z } from '@hono/zod-openapi';

import { PERMISSIONS, RBAC } from '../../../config/constants';
import { createPaginatedResponseSchema, timestampsSchema } from '../../../lib/schema-helpers';

const permissionValues = Object.values(PERMISSIONS) as [string, ...string[]];
export const permissionEnum = z.enum(permissionValues);

export const permissionResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  resource: z.string(),
  action: z.string(),
  createdAt: z.union([z.date(), z.string()]),
});

export const roleResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  organizationId: z.string().nullable(),
  isSystem: z.boolean(),
  ...timestampsSchema,
});

export const roleWithPermissionsSchema = roleResponseSchema.extend({
  permissions: z.array(permissionResponseSchema),
});

export const createRoleSchema = z.object({
  name: z
    .string()
    .min(RBAC.ROLE_NAME_MIN_LENGTH)
    .max(RBAC.ROLE_NAME_MAX_LENGTH)
    .regex(
      /^[a-z][a-z0-9_]*$/,
      'Role name must start with a letter and contain only lowercase letters, numbers, and underscores'
    ),
  description: z.string().max(RBAC.ROLE_DESCRIPTION_MAX_LENGTH).optional().nullable(),
  permissionIds: z.array(z.uuid()).optional().default([]),
});

export const updateRoleSchema = z.object({
  name: z
    .string()
    .min(RBAC.ROLE_NAME_MIN_LENGTH)
    .max(RBAC.ROLE_NAME_MAX_LENGTH)
    .regex(
      /^[a-z][a-z0-9_]*$/,
      'Role name must start with a letter and contain only lowercase letters, numbers, and underscores'
    )
    .optional(),
  description: z.string().max(RBAC.ROLE_DESCRIPTION_MAX_LENGTH).optional().nullable(),
});

export const assignPermissionsSchema = z.object({
  permissionIds: z.array(z.uuid()),
});

export const roleListResponseSchema = createPaginatedResponseSchema(roleResponseSchema);
export const permissionListResponseSchema = createPaginatedResponseSchema(permissionResponseSchema);

export const roleQuerySchema = z.object({
  search: z.string().optional(),
  includeSystem: z.enum(['true', 'false']).optional().default('true'),
});

export const myPermissionsResponseSchema = z.object({
  permissions: z.array(permissionEnum),
  role: z.string(),
  isOwner: z.boolean(),
  dentistId: z.string().nullable(),
});

export const permissionGroupSchema = z.object({
  resource: z.string(),
  permissions: z.array(permissionResponseSchema),
});

export const groupedPermissionsResponseSchema = z.object({
  groups: z.array(permissionGroupSchema),
});

export const memberPermissionsResponseSchema = z.object({
  memberId: z.string(),
  role: z.string(),
  hasCustomPermissions: z.boolean(),
  permissions: z.array(permissionEnum),
  rolePermissions: z.array(permissionEnum),
});

export const setMemberPermissionsSchema = z.object({
  permissionIds: z.array(z.uuid()),
});

export type PermissionResponse = z.infer<typeof permissionResponseSchema>;
export type RoleResponse = z.infer<typeof roleResponseSchema>;
export type RoleWithPermissions = z.infer<typeof roleWithPermissionsSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type AssignPermissionsInput = z.infer<typeof assignPermissionsSchema>;
export type RoleQueryFilters = z.infer<typeof roleQuerySchema>;
export type MyPermissionsResponse = z.infer<typeof myPermissionsResponseSchema>;
export type PermissionGroup = z.infer<typeof permissionGroupSchema>;
export type GroupedPermissionsResponse = z.infer<typeof groupedPermissionsResponseSchema>;
export type MemberPermissionsResponse = z.infer<typeof memberPermissionsResponseSchema>;
export type SetMemberPermissionsInput = z.infer<typeof setMemberPermissionsSchema>;
