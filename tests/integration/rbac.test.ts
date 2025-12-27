import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import * as schema from '../../src/db/schema';
import {
  checkPermissions,
  createPermissionCache,
  getUserPermissions,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
} from '../../src/lib/rbac';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestPermission,
  createTestRole,
  type TestContext,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('RBAC System', () => {
  let db: TestDatabase;
  let testContext: TestContext;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;

    try {
      await migrate(db, { migrationsFolder: './src/db/migrations' });
    } catch (error) {
      if (error instanceof Error && !error.message.includes('already exists')) {
        throw error;
      }
    }

    testContext = await createFullTestContext(db, { plan: 'professional' });
  });

  afterAll(async () => {
    await testContext.cleanup();
  });

  describe('Permission Utilities', () => {
    test('hasPermission returns true for exact match', () => {
      const permissions = new Set(['patients:create', 'patients:read']);
      expect(hasPermission(permissions, 'patients:create')).toBe(true);
    });

    test('hasPermission returns false for missing permission', () => {
      const permissions = new Set(['patients:read']);
      expect(hasPermission(permissions, 'patients:create')).toBe(false);
    });

    test('hasPermission returns true for owner wildcard', () => {
      const permissions = new Set(['*']);
      expect(hasPermission(permissions, 'patients:create')).toBe(true);
      expect(hasPermission(permissions, 'anything:anything')).toBe(true);
    });

    test('hasAnyPermission returns true if any permission matches', () => {
      const permissions = new Set(['patients:read', 'dentists:read']);
      expect(hasAnyPermission(permissions, ['patients:create', 'patients:read'])).toBe(true);
    });

    test('hasAnyPermission returns false if no permissions match', () => {
      const permissions = new Set(['dentists:read']);
      expect(hasAnyPermission(permissions, ['patients:create', 'patients:read'])).toBe(false);
    });

    test('hasAllPermissions returns true if all permissions match', () => {
      const permissions = new Set(['patients:create', 'patients:read', 'patients:update']);
      expect(hasAllPermissions(permissions, ['patients:create', 'patients:read'])).toBe(true);
    });

    test('hasAllPermissions returns false if any permission is missing', () => {
      const permissions = new Set(['patients:read']);
      expect(hasAllPermissions(permissions, ['patients:create', 'patients:read'])).toBe(false);
    });

    test('checkPermissions returns allowed and missing list', () => {
      const permissions = new Set(['patients:read']);
      const result = checkPermissions(permissions, ['patients:create', 'patients:read']);
      expect(result.allowed).toBe(false);
      expect(result.missing).toEqual(['patients:create']);
    });

    test('checkPermissions returns allowed true with owner wildcard', () => {
      const permissions = new Set(['*']);
      const result = checkPermissions(permissions, ['patients:create', 'patients:read']);
      expect(result.allowed).toBe(true);
      expect(result.missing).toEqual([]);
    });
  });

  describe('Permission Cache', () => {
    test('createPermissionCache returns empty Map', () => {
      const cache = createPermissionCache();
      expect(cache instanceof Map).toBe(true);
      expect(cache.size).toBe(0);
    });
  });

  describe('getUserPermissions', () => {
    test('returns empty permissions for non-member', async () => {
      const result = await getUserPermissions(db, 'non-existent-user', testContext.organization.id);
      expect(result.roleName).toBe('');
      expect(result.permissions.size).toBe(0);
      expect(result.isOwner).toBe(false);
    });

    test('returns wildcard for owner', async () => {
      const result = await getUserPermissions(db, testContext.user.id, testContext.organization.id);
      expect(result.roleName).toBe('owner');
      expect(result.permissions.has('*')).toBe(true);
      expect(result.isOwner).toBe(true);
    });
  });

  describe('Roles API', () => {
    describe('GET /roles/permissions', () => {
      test('returns all permissions', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute<{ data: unknown[] }>(app, 'GET', '/roles/permissions');
        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty('data');
        expect(Array.isArray(response.body.data)).toBe(true);
      });

      test('returns 401 without authentication', async () => {
        const app = createTestApp(db, { authenticated: false });
        const response = await testRoute(app, 'GET', '/roles/permissions');
        expect(response.status).toBe(401);
      });
    });

    describe('GET /roles', () => {
      test('returns roles for organization', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute(app, 'GET', '/roles');
        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty('data');
      });

      test('returns 400 without active organization', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: null,
        });

        const response = await testRoute(app, 'GET', '/roles');
        expect(response.status).toBe(400);
      });
    });

    describe('POST /roles', () => {
      test('creates custom role', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute<{
          id: string;
          name: string;
          isSystem: boolean;
          organizationId: string;
        }>(app, 'POST', '/roles', {
          body: {
            name: 'custom_role',
            description: 'A custom role for testing',
          },
        });

        expect(response.status).toBe(201);
        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe('custom_role');
        expect(response.body.isSystem).toBe(false);
        expect(response.body.organizationId).toBe(testContext.organization.id);
      });

      test('rejects invalid role name format', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute(app, 'POST', '/roles', {
          body: {
            name: 'Invalid Role Name',
            description: 'Should fail',
          },
        });

        expect(response.status).toBe(400);
      });
    });

    describe('PATCH /roles/:roleId', () => {
      let customRoleId: string;

      beforeAll(async () => {
        const role = await createTestRole(db, testContext.organization.id, {
          name: 'updatable_role',
        });
        customRoleId = role.id;
      });

      test('updates custom role', async () => {
        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute<{ description: string }>(
          app,
          'PATCH',
          `/roles/${customRoleId}`,
          {
            body: {
              description: 'Updated description',
            },
          }
        );

        expect(response.status).toBe(200);
        expect(response.body.description).toBe('Updated description');
      });
    });

    describe('DELETE /roles/:roleId', () => {
      test('deletes custom role', async () => {
        const role = await createTestRole(db, testContext.organization.id, {
          name: 'deletable_role',
        });

        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute(app, 'DELETE', `/roles/${role.id}`);
        expect(response.status).toBe(204);
      });
    });

    describe('PUT /roles/:roleId/permissions', () => {
      test('assigns permissions to role', async () => {
        const uniqueId = Date.now();
        const role = await createTestRole(db, testContext.organization.id, {
          name: `permission_test_role_${uniqueId}`,
        });

        const perm1 = await createTestPermission(
          db,
          `test_${uniqueId}:perm1`,
          `test_${uniqueId}`,
          'perm1'
        );
        const perm2 = await createTestPermission(
          db,
          `test_${uniqueId}:perm2`,
          `test_${uniqueId}`,
          'perm2'
        );

        const app = createTestApp(db, {
          userId: testContext.user.id,
          organizationId: testContext.organization.id,
        });

        const response = await testRoute<{ permissions: unknown[] }>(
          app,
          'PUT',
          `/roles/${role.id}/permissions`,
          {
            body: {
              permissionIds: [perm1.id, perm2.id],
            },
          }
        );

        expect(response.status).toBe(200);
        expect(response.body.permissions).toHaveLength(2);
      });
    });
  });

  describe('Permission Checks in Routes', () => {
    let restrictedUser: schema.User;
    let restrictedUserId: string;

    beforeAll(async () => {
      const id = `restricted-${Date.now()}`;
      const [user] = await db
        .insert(schema.user)
        .values({
          id,
          name: 'Restricted User',
          email: `restricted-${id}@example.com`,
          emailVerified: true,
        })
        .returning();
      restrictedUser = user!;
      restrictedUserId = restrictedUser.id;

      await db.insert(schema.member).values({
        id: `member-restricted-${id}`,
        userId: restrictedUserId,
        organizationId: testContext.organization.id,
        role: 'receptionist',
      });
    });

    test('owner can access all resources', async () => {
      const app = createTestApp(db, {
        userId: testContext.user.id,
        organizationId: testContext.organization.id,
      });

      const response = await testRoute(app, 'GET', '/patients');
      expect(response.status).toBe(200);
    });
  });
});
