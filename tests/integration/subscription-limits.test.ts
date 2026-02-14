import { eq, sql } from 'drizzle-orm';
import type { Sql } from 'postgres';

import { SUBSCRIPTION } from '../../src/config/constants';
import { dentist, member, patient, subscription } from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestUser,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

describe('Subscription Limits Enforcement', () => {
  let db: TestDatabase;
  let client: Sql;

  const contexts: {
    starter?: {
      organizationId: string;
      userId: string;
      cleanup: () => Promise<void>;
      subscriptionId: string;
    };
    professional?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
    enterprise?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
    noSub?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
    expiredTrial?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
    activeTrial?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
    errorMessages?: { organizationId: string; userId: string; cleanup: () => Promise<void> };
  } = {};

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const starterCtx = await createFullTestContext(db, { plan: 'starter' });
    const sub = await db.query.subscription.findFirst({
      where: eq(subscription.referenceId, starterCtx.organization.id),
    });
    contexts.starter = {
      organizationId: starterCtx.organization.id,
      userId: starterCtx.user.id,
      cleanup: starterCtx.cleanup,
      subscriptionId: sub?.id,
    };

    for (let i = 0; i < SUBSCRIPTION.LIMITS.STARTER.maxDentists; i++) {
      await createTestDentist(db, contexts.starter.organizationId);
    }

    const professionalCtx = await createFullTestContext(db, { plan: 'professional' });
    contexts.professional = {
      organizationId: professionalCtx.organization.id,
      userId: professionalCtx.user.id,
      cleanup: professionalCtx.cleanup,
    };

    const enterpriseCtx = await createFullTestContext(db, { plan: 'enterprise' });
    contexts.enterprise = {
      organizationId: enterpriseCtx.organization.id,
      userId: enterpriseCtx.user.id,
      cleanup: enterpriseCtx.cleanup,
    };

    const noSubCtx = await createFullTestContext(db, { plan: 'starter' });
    await db.delete(subscription).where(eq(subscription.referenceId, noSubCtx.organization.id));
    contexts.noSub = {
      organizationId: noSubCtx.organization.id,
      userId: noSubCtx.user.id,
      cleanup: noSubCtx.cleanup,
    };

    const expiredTrialCtx = await createFullTestContext(db, { plan: 'starter' });
    const expiredTrialEnd = new Date();
    expiredTrialEnd.setDate(expiredTrialEnd.getDate() - 1);
    await db
      .update(subscription)
      .set({
        status: 'trialing',
        trialStart: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
        trialEnd: expiredTrialEnd,
      })
      .where(eq(subscription.referenceId, expiredTrialCtx.organization.id));
    contexts.expiredTrial = {
      organizationId: expiredTrialCtx.organization.id,
      userId: expiredTrialCtx.user.id,
      cleanup: expiredTrialCtx.cleanup,
    };

    const activeTrialCtx = await createFullTestContext(db, { plan: 'starter' });
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 7);
    await db
      .update(subscription)
      .set({
        status: 'trialing',
        trialStart: new Date(),
        trialEnd,
      })
      .where(eq(subscription.referenceId, activeTrialCtx.organization.id));
    contexts.activeTrial = {
      organizationId: activeTrialCtx.organization.id,
      userId: activeTrialCtx.user.id,
      cleanup: activeTrialCtx.cleanup,
    };

    const errorMessagesCtx = await createFullTestContext(db, { plan: 'starter' });
    await createTestBranch(db, errorMessagesCtx.organization.id, { isMain: true });
    contexts.errorMessages = {
      organizationId: errorMessagesCtx.organization.id,
      userId: errorMessagesCtx.user.id,
      cleanup: errorMessagesCtx.cleanup,
    };
  });

  afterAll(() => {
    client.end({ timeout: 0 }).catch(() => {});
  });

  test('STARTER: should allow creating branch up to limit', async () => {
    const { organizationId, userId } = contexts.starter!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'First Branch',
        code: 'FIRST',
        isMain: true,
      },
    });

    expect(response.status).toBe(201);
  });

  test('STARTER: should reject creating branch over limit', async () => {
    const { organizationId, userId } = contexts.starter!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Second Branch',
        code: 'SECOND',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error).toHaveProperty('message');
    expect(body.error?.message).toContain('Branch limit reached');
  });

  test('STARTER: should reject creating dentist over limit', async () => {
    const { organizationId, userId } = contexts.starter!;
    const newUser = await createTestUser(db);
    const [newMember] = await db
      .insert(member)
      .values({
        id: `member-overlimit-${Date.now()}`,
        userId: newUser.id,
        organizationId,
        role: 'dentist',
      })
      .returning();
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/dentists', {
      body: {
        memberId: newMember!.id,
        licenseNumber: 'OVER-LIMIT',
        phone: '+1234567890',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error?.message).toContain('Dentist limit reached');
  });

  test('STARTER: archived dentists should not count toward dentist limit', async () => {
    const { organizationId, userId } = contexts.starter!;
    const app = createTestApp(db, { userId, organizationId });

    const [dentistToArchive] = await db
      .select({ id: dentist.id })
      .from(dentist)
      .innerJoin(member, eq(dentist.memberId, member.id))
      .where(
        sql`${member.organizationId} = ${organizationId} AND ${dentist.deletedAt} IS NULL`
      )
      .limit(1);
    expect(dentistToArchive).toBeTruthy();

    const archiveResponse = await testRoute(app, 'DELETE', `/dentists/${dentistToArchive?.id}`);
    expect(archiveResponse.status).toBe(204);

    const newUser = await createTestUser(db);
    const [newMember] = await db
      .insert(member)
      .values({
        id: `member-restored-${Date.now()}`,
        userId: newUser.id,
        organizationId,
        role: 'dentist',
      })
      .returning();
    const createResponse = await testRoute(app, 'POST', '/dentists', {
      body: {
        memberId: newMember!.id,
        licenseNumber: 'RESTORED-SLOT',
        phone: '+1234567890',
      },
    });

    expect(createResponse.status).toBe(201);
  });

  test('STARTER: should enforce patient limit when reached', async () => {
    const { organizationId, userId, subscriptionId } = contexts.starter!;

    await db
      .update(subscription)
      .set({ plan: 'starter' })
      .where(eq(subscription.id, subscriptionId));

    const currentPatients = await db
      .select()
      .from(patient)
      .where(eq(patient.organizationId, organizationId));

    const remainingPatients = SUBSCRIPTION.LIMITS.STARTER.maxPatients - currentPatients.length;
    if (remainingPatients > 0) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const genCode = () => {
        let code = '';
        for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
        return code;
      };
      const patientRows = Array.from({ length: remainingPatients }, (_, index) => ({
        firstName: 'Test',
        lastName: `Patient ${Date.now()}-${index}`,
        organizationId,
        linkCode: genCode(),
        linkToken: crypto.randomUUID(),
      }));
      await db.insert(patient).values(patientRows);
    }

    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/patients', {
      body: {
        firstName: 'Over',
        lastName: 'Limit',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error?.message).toContain('Patient limit reached');
  });

  test('STARTER: archived patients should not count toward patient limit', async () => {
    const { organizationId, userId } = contexts.starter!;
    const app = createTestApp(db, { userId, organizationId });

    const activePatient = await db.query.patient.findFirst({
      where: (p, { and, eq }) => and(eq(p.organizationId, organizationId), eq(p.isActive, true)),
      columns: { id: true },
    });
    expect(activePatient).toBeTruthy();

    const archiveResponse = await testRoute(app, 'DELETE', `/patients/${activePatient?.id}`);
    expect(archiveResponse.status).toBe(204);

    const createResponse = await testRoute(app, 'POST', '/patients', {
      body: {
        firstName: 'Archive',
        lastName: 'FreedSlot',
      },
    });
    expect(createResponse.status).toBe(201);
  });

  test('PROFESSIONAL: should allow creating up to 3 branches', async () => {
    const { organizationId, userId } = contexts.professional!;
    const app = createTestApp(db, { userId, organizationId });

    for (let i = 1; i <= SUBSCRIPTION.LIMITS.PROFESSIONAL.maxBranches; i++) {
      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: `Pro Branch ${i}`,
          code: `PRO-${i}`,
          isMain: i === 1,
        },
      });
      expect(response.status).toBe(201);
    }

    const overLimitResponse = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Over Limit Branch',
        code: 'OVER',
      },
    });
    expect(overLimitResponse.status).toBe(403);
  });

  test('ENTERPRISE: should allow creating unlimited branches', async () => {
    const { organizationId, userId } = contexts.enterprise!;
    const app = createTestApp(db, { userId, organizationId });

    for (let i = 1; i <= 5; i++) {
      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: `Enterprise Branch ${i}`,
          code: `ENT-${i}`,
          isMain: i === 1,
        },
      });
      expect(response.status).toBe(201);
    }
  });

  test('NO SUBSCRIPTION: should reject all create operations without subscription', async () => {
    const { organizationId, userId } = contexts.noSub!;
    const app = createTestApp(db, { userId, organizationId });

    const branchResponse = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'No Sub Branch',
        code: 'NOSUB',
      },
    });
    expect(branchResponse.status).toBe(403);
    const branchBody = branchResponse.body as { error?: { message?: string } };
    expect(branchBody.error?.message).toContain('No active subscription');

    const patientResponse = await testRoute(app, 'POST', '/patients', {
      body: {
        firstName: 'No',
        lastName: 'Sub',
      },
    });
    expect(patientResponse.status).toBe(403);
  });

  test('EXPIRED TRIAL: should reject operations with expired trial', async () => {
    const { organizationId, userId } = contexts.expiredTrial!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Expired Trial Branch',
        code: 'EXPIRED',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error?.message).toContain('trial has expired');
  });

  test('ACTIVE TRIAL: should allow operations during active trial', async () => {
    const { organizationId, userId } = contexts.activeTrial!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Trial Branch',
        code: 'TRIAL',
        isMain: true,
      },
    });

    expect(response.status).toBe(201);
  });

  test('ACTIVE TRIAL: should still enforce plan limits during trial', async () => {
    const { organizationId, userId } = contexts.activeTrial!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Second Trial Branch',
        code: 'TRIAL2',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error?.message).toContain('Branch limit reached');
  });

  test('ERROR MESSAGES: should include upgrade prompt in limit error message', async () => {
    const { organizationId, userId } = contexts.errorMessages!;
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute(app, 'POST', '/branches', {
      body: {
        name: 'Over Limit',
        code: 'OVER',
      },
    });

    expect(response.status).toBe(403);
    const body = response.body as { error?: { message?: string } };
    expect(body.error?.message).toContain('upgrade');
  });
});
