import { eq } from 'drizzle-orm';

import {
  ACTIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  RESOURCES,
  SYSTEM_ROLES,
} from '../src/config/constants';
import { db } from '../src/db';
import { permission, role, rolePermission } from '../src/db/schema';

interface PermissionDefinition {
  name: string;
  description: string;
  resource: string;
  action: string;
}

const generatePermissionDefinitions = (): PermissionDefinition[] => {
  const definitions: PermissionDefinition[] = [];

  const resourceDescriptions: Record<string, string> = {
    [RESOURCES.PATIENTS]: 'Patient records',
    [RESOURCES.DENTISTS]: 'Dentist profiles',
    [RESOURCES.BRANCHES]: 'Clinic branches',
    [RESOURCES.VISITS]: 'Visits',
    [RESOURCES.INVOICES]: 'Invoices',
    [RESOURCES.PAYMENTS]: 'Payments',
    [RESOURCES.UPLOADS]: 'File uploads',
    [RESOURCES.ROLES]: 'Roles and permissions',
    [RESOURCES.STAFF]: 'Staff members',
    [RESOURCES.TREASURY]: 'Treasury',
    [RESOURCES.STOCK]: 'Stock items',
  };

  const actionDescriptions: Record<string, string> = {
    [ACTIONS.CREATE]: 'Create',
    [ACTIONS.READ]: 'View',
    [ACTIONS.UPDATE]: 'Update',
    [ACTIONS.DELETE]: 'Delete',
    [ACTIONS.ISSUE]: 'Issue',
    [ACTIONS.CANCEL]: 'Cancel',
    [ACTIONS.MANAGE]: 'Manage',
  };

  for (const permValue of Object.values(PERMISSIONS)) {
    const parts = permValue.split(':');
    const resourcePart = parts[0];
    const actionPart = parts[1];

    if (!resourcePart || !actionPart) {
      console.warn(`⚠ Invalid permission format: ${permValue}`);
      continue;
    }

    const resourceDesc = resourceDescriptions[resourcePart] || resourcePart;
    const actionDesc = actionDescriptions[actionPart] || actionPart;

    definitions.push({
      name: permValue,
      description: `${actionDesc} ${resourceDesc.toLowerCase()}`,
      resource: resourcePart,
      action: actionPart,
    });
  }

  return definitions;
};

const roleDescriptions: Record<string, string> = {
  [SYSTEM_ROLES.OWNER]: 'Organization owner with full access to all features',
  [SYSTEM_ROLES.ADMIN]: 'Administrator with access to most features except billing',
  [SYSTEM_ROLES.DENTIST]: 'Dental practitioner with clinical access',
  [SYSTEM_ROLES.RECEPTIONIST]: 'Front desk staff with visit and patient access',
  [SYSTEM_ROLES.PATIENT]: 'Patient with view-only access to their own data',
};

export async function seedPermissions() {
  console.log('🔐 Seeding permissions...');

  const permissionDefs = generatePermissionDefinitions();

  for (const perm of permissionDefs) {
    const existing = await db.query.permission.findFirst({
      where: eq(permission.name, perm.name),
    });

    if (!existing) {
      await db.insert(permission).values({
        name: perm.name,
        description: perm.description,
        resource: perm.resource,
        action: perm.action,
      });
      console.log(`  ✓ Created permission: ${perm.name}`);
    } else {
      console.log(`  - Permission exists: ${perm.name}`);
    }
  }

  console.log(`✓ Seeded ${permissionDefs.length} permissions\n`);
}

export async function seedSystemRoles() {
  console.log('👥 Seeding system roles...');

  for (const roleName of Object.values(SYSTEM_ROLES)) {
    const existing = await db.query.role.findFirst({
      where: eq(role.name, roleName),
    });

    if (!existing) {
      await db.insert(role).values({
        name: roleName,
        description: roleDescriptions[roleName],
        organizationId: null,
        isSystem: true,
      });
      console.log(`  ✓ Created system role: ${roleName}`);
    } else {
      console.log(`  - Role exists: ${roleName}`);
    }
  }

  console.log(`✓ Seeded ${Object.values(SYSTEM_ROLES).length} system roles\n`);
}

export async function assignPermissionsToRoles() {
  console.log('🔗 Assigning permissions to roles...');

  for (const [roleName, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    if (roleName === SYSTEM_ROLES.OWNER) {
      console.log(`  - Skipping owner (uses wildcard)`);
      continue;
    }

    if (roleName === SYSTEM_ROLES.PATIENT) {
      console.log(`  - Skipping patient (no clinic permissions)`);
      continue;
    }

    const roleRecord = await db.query.role.findFirst({
      where: eq(role.name, roleName),
    });

    if (!roleRecord) {
      console.log(`  ⚠ Role not found: ${roleName}`);
      continue;
    }

    let assignedCount = 0;

    for (const permName of permissions) {
      const permRecord = await db.query.permission.findFirst({
        where: eq(permission.name, permName),
      });

      if (!permRecord) {
        console.log(`  ⚠ Permission not found: ${permName}`);
        continue;
      }

      const existing = await db.query.rolePermission.findFirst({
        where: (rp, { and, eq }) =>
          and(eq(rp.roleId, roleRecord.id), eq(rp.permissionId, permRecord.id)),
      });

      if (!existing) {
        await db.insert(rolePermission).values({
          roleId: roleRecord.id,
          permissionId: permRecord.id,
        });
        assignedCount++;
      }
    }

    console.log(`  ✓ ${roleName}: ${assignedCount} permissions assigned`);
  }

  console.log(`✓ Permission assignment complete\n`);
}

async function main() {
  console.log('\n========================================');
  console.log('  RBAC Seed Script');
  console.log('========================================\n');

  try {
    await seedPermissions();
    await seedSystemRoles();
    await assignPermissionsToRoles();

    console.log('========================================');
    console.log('  ✅ RBAC seeding completed successfully!');
    console.log('========================================\n');
  } catch (error) {
    console.error('❌ Error seeding RBAC:', error);
    process.exit(1);
  }

  process.exit(0);
}

if (import.meta.main) {
  main();
}
