import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import { createFullTestContext } from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Treatments API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, { plan: 'professional' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  test('creates treatment with valid payload', async () => {
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Composite Filling',
        code: 'CFILL',
        description: 'Composite resin restoration',
        color: '#FF6600',
        price: 250,
        sortOrder: 2,
        isActive: true,
      },
    });

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty('name', 'Composite Filling');
    expect(response.body).toHaveProperty('code', 'CFILL');
    expect(response.body).toHaveProperty('color', '#FF6600');
    expect(response.body).toHaveProperty('price', 250);
    expect(response.body).toHaveProperty('isActive', true);
  });

  test('rejects duplicate name in same organization', async () => {
    const app = createTestApp(db, { userId, organizationId });

    await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Root Canal',
        code: 'RCT-A',
        color: '#1E90FF',
        price: 900,
      },
    });

    const duplicate = await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Root Canal',
        code: 'RCT-B',
        color: '#1E90FF',
        price: 950,
      },
    });

    expect(duplicate.status).toBe(409);
  });

  test('rejects duplicate code in same organization', async () => {
    const app = createTestApp(db, { userId, organizationId });

    await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Implant Planning',
        code: 'IMPL-01',
        color: '#22C55E',
        price: 1200,
      },
    });

    const duplicate = await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Implant Surgery',
        code: 'IMPL-01',
        color: '#16A34A',
        price: 2400,
      },
    });

    expect(duplicate.status).toBe(409);
  });

  test('updates treatment fields', async () => {
    const app = createTestApp(db, { userId, organizationId });

    const created = await testRoute<{ id: string }>(app, 'POST', '/treatments', {
      body: {
        name: 'Whitening',
        code: 'WHITE',
        color: '#A855F7',
        price: 500,
      },
    });

    expect(created.status).toBe(201);

    const updated = await testRoute(app, 'PATCH', `/treatments/${created.body.id}`, {
      body: {
        name: 'Teeth Whitening',
        color: '#0EA5E9',
        price: 650,
        isActive: false,
        sortOrder: 9,
      },
    });

    expect(updated.status).toBe(200);
    expect(updated.body).toHaveProperty('name', 'Teeth Whitening');
    expect(updated.body).toHaveProperty('color', '#0EA5E9');
    expect(updated.body).toHaveProperty('price', 650);
    expect(updated.body).toHaveProperty('isActive', false);
    expect(updated.body).toHaveProperty('sortOrder', 9);
  });

  test('returns list and summary', async () => {
    const app = createTestApp(db, { userId, organizationId });

    await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Scaling',
        code: 'SCALE',
        color: '#F97316',
        price: 180,
        isActive: true,
      },
    });
    await testRoute(app, 'POST', '/treatments', {
      body: {
        name: 'Archive Example',
        code: 'ARCH',
        color: '#64748B',
        price: 210,
        isActive: false,
      },
    });

    const listResponse = await testRoute(app, 'GET', '/treatments', {
      query: {
        page: '1',
        limit: '20',
        search: 'Scal',
        sortBy: 'name',
        sortOrder: 'asc',
      },
    });
    expect(listResponse.status).toBe(200);
    expect(Array.isArray((listResponse.body as { data: unknown[] }).data)).toBe(true);

    const summaryResponse = await testRoute(app, 'GET', '/treatments/summary', {
      query: { isActive: 'true' },
    });
    expect(summaryResponse.status).toBe(200);
    const summaryData = (summaryResponse.body as { data: { isActive: boolean }[] }).data;
    expect(summaryData.every((item) => item.isActive)).toBe(true);
  });

  test('forbids cross-organization detail and update', async () => {
    const otherContext = await createFullTestContext(db, { plan: 'professional' });
    const [otherTreatment] = await db
      .insert(schema.treatment)
      .values({
        organizationId: otherContext.organization.id,
        name: 'Other Org Treatment',
        code: 'OTHER',
        color: '#111111',
        price: 400,
        sortOrder: 0,
        isActive: true,
      })
      .returning();

    const app = createTestApp(db, { userId, organizationId });

    const getResponse = await testRoute(app, 'GET', `/treatments/${otherTreatment!.id}`);
    expect(getResponse.status).toBe(403);

    const patchResponse = await testRoute(app, 'PATCH', `/treatments/${otherTreatment!.id}`, {
      body: { name: 'Should Not Update' },
    });
    expect(patchResponse.status).toBe(403);

    await db.delete(schema.treatment).where(eq(schema.treatment.id, otherTreatment!.id));
    await otherContext.cleanup();
  });
});
