import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { auth, stripeClient } from '../src/config/auth';
import { SUBSCRIPTION } from '../src/config/constants';
import { env } from '../src/config/env';
import { db } from '../src/db';
import { member, organization, session, subscription, user } from '../src/db/schema';

const isStripeFullyConfigured = !!(
  env.STRIPE_SECRET_KEY &&
  env.STRIPE_WEBHOOK_SECRET &&
  env.STRIPE_STARTER_PRICE_ID
);

const TEST_USER = {
  email: `stripe-e2e-${Date.now()}@example.com`,
  password: 'TestPassword123!',
  name: 'Stripe E2E Test User',
};

let testUserId: string;
let testOrganizationId: string;
let sessionToken: string;

const cleanupTestData = async () => {
  if (testUserId) {
    await db.delete(session).where(eq(session.userId, testUserId));
  }
  if (testOrganizationId) {
    await db.delete(subscription).where(eq(subscription.referenceId, testOrganizationId));
    await db.delete(member).where(eq(member.organizationId, testOrganizationId));
    await db.delete(organization).where(eq(organization.id, testOrganizationId));
  }
  if (testUserId) {
    await db.delete(user).where(eq(user.id, testUserId));
  }
};

describe('Stripe E2E Tests (requires Stripe CLI)', () => {
  beforeAll(async () => {
    if (!isStripeFullyConfigured) {
      console.warn('⚠️  Stripe not fully configured - some tests will be skipped');
      console.warn(
        '   Required env vars: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_STARTER_PRICE_ID'
      );
      return;
    }
    await cleanupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
  });

  describe('Setup', () => {
    test('should create test user', async () => {
      if (!isStripeFullyConfigured) return;

      const response = await auth.api.signUpEmail({
        body: {
          email: TEST_USER.email,
          password: TEST_USER.password,
          name: TEST_USER.name,
        },
      });

      expect(response.user).toBeDefined();
      testUserId = response.user.id;

      const userSession = await db.query.session.findFirst({
        where: eq(session.userId, testUserId),
      });
      if (userSession) {
        sessionToken = userSession.token;
      }
    });

    test.skipIf(!isStripeFullyConfigured)('should get session token from signup', async () => {
      expect(sessionToken).toBeDefined();
    });

    test.skipIf(!isStripeFullyConfigured || !sessionToken)(
      'should create organization',
      async () => {
        if (!sessionToken) {
          console.info('Skipping: No session token available');
          return;
        }

        const response = await auth.api.createOrganization({
          body: {
            name: 'Stripe E2E Test Clinic',
            slug: `stripe-e2e-clinic-${Date.now()}`,
          },
          headers: {
            cookie: `better-auth.session_token=${sessionToken}`,
          },
        });

        expect(response?.id).toBeDefined();
        testOrganizationId = response!.id;
      }
    );

    test('should verify Stripe customer exists', async () => {
      if (!isStripeFullyConfigured || !stripeClient || !testUserId) return;

      const dbUser = await db.query.user.findFirst({
        where: eq(user.id, testUserId),
      });

      expect(dbUser?.stripeCustomerId).toBeDefined();

      const stripeCustomer = await stripeClient.customers.retrieve(dbUser!.stripeCustomerId!);
      expect(stripeCustomer.id).toBe(dbUser!.stripeCustomerId!);
    });
  });

  describe('Subscription Upgrade Flow', () => {
    test.skipIf(!isStripeFullyConfigured || !sessionToken)(
      'should generate checkout URL for subscription with trial',
      async () => {
        if (!testOrganizationId || !sessionToken) {
          console.info('Skipping: No organization or session available');
          return;
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const response = await (auth.api as any).upgradeSubscription({
          body: {
            plan: SUBSCRIPTION.PLANS.STARTER,
            referenceId: testOrganizationId,
            successUrl: 'http://localhost:3000/success',
            cancelUrl: 'http://localhost:3000/cancel',
          },
          headers: {
            cookie: `better-auth.session_token=${sessionToken}`,
          },
        });

        expect(response).toBeDefined();
        expect(response.url).toBeDefined();
        console.info('Checkout URL:', response.url);
      }
    );
  });
});
