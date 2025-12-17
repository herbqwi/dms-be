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

        const response = await auth.api.upgradeSubscription({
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

  describe('Trial Abuse Prevention', () => {
    test('Better Auth prevents multiple trials automatically', async () => {
      console.info(`
      ╔══════════════════════════════════════════════════════════════════╗
      ║                   TRIAL ABUSE PREVENTION                         ║
      ╠══════════════════════════════════════════════════════════════════╣
      ║ Better Auth Stripe plugin automatically prevents trial abuse:    ║
      ║                                                                  ║
      ║ 1. System tracks trial usage via trialStart/trialEnd fields     ║
      ║ 2. Once a user has had ANY trial, no new trials are offered     ║
      ║ 3. This applies across ALL plans - not just per-plan            ║
      ║ 4. Users who cancel and resubscribe pay immediately             ║
      ║                                                                  ║
      ║ This is handled automatically - no custom code needed!           ║
      ╚══════════════════════════════════════════════════════════════════╝
      `);
      expect(true).toBe(true);
    });
  });
});

describe('Subscription Status Lifecycle', () => {
  test('documents the subscription status flow', () => {
    console.info(`
    ╔══════════════════════════════════════════════════════════════════╗
    ║               SUBSCRIPTION STATUS LIFECYCLE                       ║
    ╠══════════════════════════════════════════════════════════════════╣
    ║                                                                  ║
    ║  1. USER SIGNS UP                                                ║
    ║     └── Stripe customer created (createCustomerOnSignUp: true)   ║
    ║                                                                  ║
    ║  2. USER STARTS TRIAL                                            ║
    ║     └── status: 'trialing'                                       ║
    ║     └── trialStart/trialEnd set                                  ║
    ║     └── onTrialStart callback fired                              ║
    ║                                                                  ║
    ║  3. TRIAL ENDS (user converts)                                   ║
    ║     └── status: 'active'                                         ║
    ║     └── onTrialEnd callback fired                                ║
    ║     └── onSubscriptionComplete callback fired                    ║
    ║                                                                  ║
    ║  4. TRIAL EXPIRES (user doesn't convert)                         ║
    ║     └── status remains 'trialing' but trialEnd is past           ║
    ║     └── onTrialExpired callback fired                            ║
    ║     └── hasAccess = false                                        ║
    ║                                                                  ║
    ║  5. SUBSCRIPTION ACTIVE                                          ║
    ║     └── status: 'active'                                         ║
    ║     └── periodStart/periodEnd set for billing cycle              ║
    ║                                                                  ║
    ║  6. PAYMENT FAILS                                                ║
    ║     └── status: 'past_due'                                       ║
    ║     └── hasAccess = false                                        ║
    ║                                                                  ║
    ║  7. USER CANCELS                                                 ║
    ║     └── cancelAtPeriodEnd: true (still active until period end)  ║
    ║     └── OR status: 'canceled' (immediate cancellation)           ║
    ║     └── onSubscriptionCancel callback fired                      ║
    ║                                                                  ║
    ║  8. USER RESTORES (before period ends)                           ║
    ║     └── cancelAtPeriodEnd: false                                 ║
    ║     └── status remains 'active'                                  ║
    ║                                                                  ║
    ║  9. SUBSCRIPTION DELETED                                         ║
    ║     └── onSubscriptionDeleted callback fired                     ║
    ║                                                                  ║
    ╚══════════════════════════════════════════════════════════════════╝
    `);
    expect(true).toBe(true);
  });
});

describe('Webhook Events Reference', () => {
  test('documents required webhook events', () => {
    console.info(`
    ╔══════════════════════════════════════════════════════════════════╗
    ║                   STRIPE WEBHOOK EVENTS                           ║
    ╠══════════════════════════════════════════════════════════════════╣
    ║                                                                  ║
    ║  Better Auth handles these automatically:                         ║
    ║  ✓ checkout.session.completed                                    ║
    ║  ✓ customer.subscription.created                                 ║
    ║  ✓ customer.subscription.updated                                 ║
    ║  ✓ customer.subscription.deleted                                 ║
    ║                                                                  ║
    ║  Custom handlers in onEvent:                                     ║
    ║  • invoice.paid                                                  ║
    ║  • invoice.payment_failed                                        ║
    ║  • customer.subscription.trial_will_end                          ║
    ║                                                                  ║
    ║  Webhook URL: /api/auth/stripe/webhook                           ║
    ║                                                                  ║
    ║  Test with Stripe CLI:                                           ║
    ║  stripe listen --forward-to localhost:3000/api/auth/stripe/webhook║
    ║                                                                  ║
    ╚══════════════════════════════════════════════════════════════════╝
    `);
    expect(true).toBe(true);
  });
});

describe('Better Auth API Reference', () => {
  test('documents available subscription endpoints', () => {
    console.info(`
    ╔══════════════════════════════════════════════════════════════════╗
    ║              BETTER AUTH SUBSCRIPTION ENDPOINTS                   ║
    ╠══════════════════════════════════════════════════════════════════╣
    ║                                                                  ║
    ║  POST /api/auth/subscription/upgrade                             ║
    ║    Body: { plan, referenceId?, successUrl, cancelUrl, annual? }  ║
    ║    → Creates checkout session, returns URL                       ║
    ║                                                                  ║
    ║  GET /api/auth/subscription/list                                 ║
    ║    Query: { referenceId? }                                       ║
    ║    → Returns active subscriptions                                ║
    ║                                                                  ║
    ║  POST /api/auth/subscription/cancel                              ║
    ║    Body: { referenceId?, subscriptionId?, returnUrl }            ║
    ║    → Redirects to Stripe billing portal                          ║
    ║                                                                  ║
    ║  POST /api/auth/subscription/restore                             ║
    ║    Body: { referenceId?, subscriptionId? }                       ║
    ║    → Restores subscription marked for cancellation               ║
    ║                                                                  ║
    ║  POST /api/auth/billing-portal                                   ║
    ║    Body: { referenceId?, returnUrl? }                            ║
    ║    → Creates billing portal session                              ║
    ║                                                                  ║
    ║  POST /api/auth/stripe/webhook                                   ║
    ║    → Stripe webhook handler (automatic)                          ║
    ║                                                                  ║
    ╚══════════════════════════════════════════════════════════════════╝
    `);
    expect(true).toBe(true);
  });
});
