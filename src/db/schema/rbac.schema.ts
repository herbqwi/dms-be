import { boolean, index, pgTable, text, unique } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { member, organization } from './organization.schema';

export const permission = pgTable('permission', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  description: text('description'),
  resource: text('resource').notNull(),
  action: text('action').notNull(),
  createdAt: timestamps.createdAt,
});

export const role = pgTable(
  'role',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    description: text('description'),
    organizationId: text('organization_id').references(() => organization.id, {
      onDelete: 'cascade',
    }),
    isSystem: boolean('is_system').notNull().default(false),
    ...timestamps,
  },
  (table) => [
    unique('role_name_org_unique').on(table.name, table.organizationId),
    index('role_organization_idx').on(table.organizationId),
    index('role_name_idx').on(table.name),
  ]
);

export const rolePermission = pgTable(
  'role_permission',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    permissionId: text('permission_id')
      .notNull()
      .references(() => permission.id, { onDelete: 'cascade' }),
  },
  (table) => [
    unique('role_permission_unique').on(table.roleId, table.permissionId),
    index('role_permission_role_idx').on(table.roleId),
  ]
);

export const memberPermission = pgTable(
  'member_permission',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    memberId: text('member_id')
      .notNull()
      .references(() => member.id, { onDelete: 'cascade' }),
    permissionId: text('permission_id')
      .notNull()
      .references(() => permission.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    unique('member_permission_unique').on(table.memberId, table.permissionId),
    index('member_permission_member_idx').on(table.memberId),
  ]
);

export type Permission = typeof permission.$inferSelect;
export type NewPermission = typeof permission.$inferInsert;
export type Role = typeof role.$inferSelect;
export type NewRole = typeof role.$inferInsert;
export type RolePermission = typeof rolePermission.$inferSelect;
export type NewRolePermission = typeof rolePermission.$inferInsert;
export type MemberPermission = typeof memberPermission.$inferSelect;
export type NewMemberPermission = typeof memberPermission.$inferInsert;
