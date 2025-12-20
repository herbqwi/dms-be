import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import { SUBSCRIPTION } from '../../src/config/constants';
import * as schema from '../../src/db/schema';

export type TestDatabase = ReturnType<typeof drizzle<typeof schema>>;

export const createTestDb = () => {
  const connectionString = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('TEST_DATABASE_URL or DATABASE_URL must be set for testing');
  }

  const client = postgres(connectionString, { max: 1 });
  const db = drizzle(client, { schema });

  return { db, client };
};

export const cleanTestOrganization = async (db: TestDatabase, organizationId: string) => {
  const invoices = await db
    .select({ id: schema.invoice.id })
    .from(schema.invoice)
    .where(eq(schema.invoice.organizationId, organizationId));

  if (invoices.length > 0) {
    const invoiceIds = invoices.map((i) => i.id);
    await db.delete(schema.payment).where(inArray(schema.payment.invoiceId, invoiceIds));
  }

  await db.delete(schema.invoice).where(eq(schema.invoice.organizationId, organizationId));

  const plans = await db
    .select({ id: schema.treatmentPlan.id })
    .from(schema.treatmentPlan)
    .where(eq(schema.treatmentPlan.organizationId, organizationId));

  if (plans.length > 0) {
    const planIds = plans.map((p) => p.id);
    await db
      .delete(schema.treatmentProcedure)
      .where(inArray(schema.treatmentProcedure.treatmentPlanId, planIds));
  }

  await db
    .delete(schema.treatmentPlan)
    .where(eq(schema.treatmentPlan.organizationId, organizationId));
  await db.delete(schema.appointment).where(eq(schema.appointment.organizationId, organizationId));
  await db.delete(schema.patient).where(eq(schema.patient.organizationId, organizationId));
  await db.delete(schema.dentist).where(eq(schema.dentist.organizationId, organizationId));
  await db.delete(schema.branch).where(eq(schema.branch.organizationId, organizationId));
  await db.delete(schema.subscription).where(eq(schema.subscription.referenceId, organizationId));
  await db.delete(schema.invitation).where(eq(schema.invitation.organizationId, organizationId));
  await db.delete(schema.member).where(eq(schema.member.organizationId, organizationId));
  await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
};

export const cleanupTestUsers = async (db: TestDatabase, userIds: string[]) => {
  if (userIds.length > 0) {
    await db.delete(schema.session).where(inArray(schema.session.userId, userIds));
    await db.delete(schema.account).where(inArray(schema.account.userId, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  }
};

export const seedTestOrganization = async (
  db: TestDatabase,
  options?: {
    plan?: 'starter' | 'professional' | 'enterprise';
    status?: 'active' | 'trialing';
    trialDays?: number;
  }
) => {
  const uniqueId = Date.now();
  const plan = options?.plan || 'professional';
  const status = options?.status || 'active';

  const [testUser] = await db
    .insert(schema.user)
    .values({
      id: `test-user-${uniqueId}`,
      name: 'Test User',
      email: `test-${uniqueId}@example.com`,
      emailVerified: true,
    })
    .returning();

  const [testOrg] = await db
    .insert(schema.organization)
    .values({
      id: `test-org-${uniqueId}`,
      name: `Test Organization ${uniqueId}`,
      slug: `test-org-${uniqueId}`,
    })
    .returning();

  await db.insert(schema.member).values({
    id: `test-member-${uniqueId}`,
    userId: testUser!.id,
    organizationId: testOrg!.id,
    role: 'owner',
  });

  const periodEnd = new Date();
  periodEnd.setMonth(periodEnd.getMonth() + 1);

  const trialEnd = options?.trialDays
    ? new Date(Date.now() + options.trialDays * 24 * 60 * 60 * 1000)
    : null;

  await db.insert(schema.subscription).values({
    id: `test-sub-${uniqueId}`,
    plan: SUBSCRIPTION.PLANS[plan.toUpperCase() as keyof typeof SUBSCRIPTION.PLANS] || plan,
    referenceId: testOrg!.id,
    status,
    periodStart: new Date(),
    periodEnd,
    trialStart: status === 'trialing' ? new Date() : null,
    trialEnd: status === 'trialing' ? trialEnd : null,
  });

  return {
    user: testUser!,
    organization: testOrg!,
    cleanup: async () => {
      await cleanTestOrganization(db, testOrg!.id);
      await cleanupTestUsers(db, [testUser!.id]);
    },
  };
};
