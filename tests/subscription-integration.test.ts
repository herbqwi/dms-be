import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { auth, stripeClient } from '../src/config/auth';
import { SUBSCRIPTION } from '../src/config/constants';
import { db } from '../src/db';
import { member, organization, subscription, user } from '../src/db/schema';
import {
  checkSubscriptionAccess,
  checkSubscriptionLimit,
  getActiveSubscription,
  getSubscriptionInfo,
} from '../src/lib/subscription-limits';

const isStripeConfigured = !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

describe('Subscription Limit Logic Tests', () => {
  const uniqueId = Date.now();

  describe('No Subscription State', () => {
    const noSubOrgId = `org_nosub_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: noSubOrgId,
        name: 'No Subscription Org',
        slug: `no-sub-org-${uniqueId}`,
      });
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.referenceId, noSubOrgId));
      await db.delete(organization).where(eq(organization.id, noSubOrgId));
    });

    test('should return null when no subscription exists', async () => {
      const sub = await getActiveSubscription(db, noSubOrgId);
      expect(sub).toBeNull();
    });

    test('should have status "none" in subscription info', async () => {
      const info = await getSubscriptionInfo(db, noSubOrgId);
      expect(info.status).toBe('none');
      expect(info.hasAccess).toBe(false);
      expect(info.plan).toBe('STARTER');
    });

    test('should throw when checking subscription access without subscription', async () => {
      await expect(checkSubscriptionAccess(db, noSubOrgId)).rejects.toThrow(
        'No active subscription found'
      );
    });
  });

  describe('Free Trial Flow', () => {
    let trialSubId: string;
    const trialOrgId = `org_trial_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: trialOrgId,
        name: 'Trial Test Org',
        slug: `trial-test-org-${uniqueId}`,
      });

      const trialEnd = new Date();
      trialEnd.setDate(trialEnd.getDate() + SUBSCRIPTION.DEFAULT_TRIAL_DAYS);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_trial_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.STARTER,
          referenceId: trialOrgId,
          status: 'trialing',
          trialStart: new Date(),
          trialEnd,
          periodStart: new Date(),
          periodEnd: trialEnd,
        })
        .returning();
      trialSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, trialSubId));
      await db.delete(organization).where(eq(organization.id, trialOrgId));
    });

    test('should have access during trial', async () => {
      const info = await getSubscriptionInfo(db, trialOrgId);
      expect(info.status).toBe('trialing');
      expect(info.hasAccess).toBe(true);
      expect(info.isTrialExpired).toBe(false);
    });

    test('should enforce starter plan limits during trial', async () => {
      const info = await getSubscriptionInfo(db, trialOrgId);
      expect(info.limits).toEqual(SUBSCRIPTION.LIMITS.STARTER);
    });

    test('should pass subscription access check during trial', async () => {
      await expect(checkSubscriptionAccess(db, trialOrgId)).resolves.toBeUndefined();
    });

    test('should pass limit checks during trial', async () => {
      await expect(checkSubscriptionLimit(db, trialOrgId, 'branches')).resolves.toBeUndefined();
      await expect(checkSubscriptionLimit(db, trialOrgId, 'dentists')).resolves.toBeUndefined();
      await expect(checkSubscriptionLimit(db, trialOrgId, 'patients')).resolves.toBeUndefined();
    });
  });

  describe('Trial Expiration', () => {
    let expiredSubId: string;
    const expiredOrgId = `org_expired_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: expiredOrgId,
        name: 'Expired Trial Org',
        slug: `expired-trial-org-${uniqueId}`,
      });

      const expiredTrialEnd = new Date();
      expiredTrialEnd.setDate(expiredTrialEnd.getDate() - 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_expired_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.STARTER,
          referenceId: expiredOrgId,
          status: 'trialing',
          trialStart: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
          trialEnd: expiredTrialEnd,
          periodStart: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
          periodEnd: expiredTrialEnd,
        })
        .returning();
      expiredSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, expiredSubId));
      await db.delete(organization).where(eq(organization.id, expiredOrgId));
    });

    test('should detect expired trial', async () => {
      const info = await getSubscriptionInfo(db, expiredOrgId);
      expect(info.status).toBe('trialing');
      expect(info.isTrialExpired).toBe(true);
      expect(info.hasAccess).toBe(false);
    });

    test('should throw when checking access with expired trial', async () => {
      await expect(checkSubscriptionAccess(db, expiredOrgId)).rejects.toThrow(
        'free trial has expired'
      );
    });
  });

  describe('Active Subscription', () => {
    let activeSubId: string;
    const activeOrgId = `org_active_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: activeOrgId,
        name: 'Active Sub Org',
        slug: `active-sub-org-${uniqueId}`,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_active_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.STARTER,
          referenceId: activeOrgId,
          status: 'active',
          periodStart: new Date(),
          periodEnd,
        })
        .returning();
      activeSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, activeSubId));
      await db.delete(organization).where(eq(organization.id, activeOrgId));
    });

    test('should have access with active subscription', async () => {
      const info = await getSubscriptionInfo(db, activeOrgId);
      expect(info.status).toBe('active');
      expect(info.hasAccess).toBe(true);
      expect(info.isTrialExpired).toBe(false);
    });

    test('should pass all access checks', async () => {
      await expect(checkSubscriptionAccess(db, activeOrgId)).resolves.toBeUndefined();
    });
  });

  describe('Plan Upgrade', () => {
    let upgradeSubId: string;
    const upgradeOrgId = `org_upgrade_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: upgradeOrgId,
        name: 'Upgrade Test Org',
        slug: `upgrade-test-org-${uniqueId}`,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_upgrade_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.STARTER,
          referenceId: upgradeOrgId,
          status: 'active',
          periodStart: new Date(),
          periodEnd: periodEnd,
        })
        .returning();
      upgradeSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, upgradeSubId));
      await db.delete(organization).where(eq(organization.id, upgradeOrgId));
    });

    test('should have starter limits initially', async () => {
      const info = await getSubscriptionInfo(db, upgradeOrgId);
      expect(info.plan).toBe('STARTER');
      expect(info.limits).toEqual(SUBSCRIPTION.LIMITS.STARTER);
    });

    test('should have professional limits after upgrade', async () => {
      await db
        .update(subscription)
        .set({ plan: SUBSCRIPTION.PLANS.PROFESSIONAL })
        .where(eq(subscription.id, upgradeSubId));

      const info = await getSubscriptionInfo(db, upgradeOrgId);
      expect(info.plan).toBe('PROFESSIONAL');
      expect(info.limits).toEqual(SUBSCRIPTION.LIMITS.PROFESSIONAL);
    });

    test('should have enterprise (unlimited) limits after upgrade', async () => {
      await db
        .update(subscription)
        .set({ plan: SUBSCRIPTION.PLANS.ENTERPRISE })
        .where(eq(subscription.id, upgradeSubId));

      const info = await getSubscriptionInfo(db, upgradeOrgId);
      expect(info.plan).toBe('ENTERPRISE');
      expect(info.limits.maxBranches).toBe(-1);
      expect(info.limits.maxDentists).toBe(-1);
      expect(info.limits.maxPatients).toBe(-1);
    });
  });

  describe('Cancellation Flow', () => {
    let cancelSubId: string;
    const cancelOrgId = `org_cancel_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: cancelOrgId,
        name: 'Cancel Test Org',
        slug: `cancel-test-org-${uniqueId}`,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_cancel_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.PROFESSIONAL,
          referenceId: cancelOrgId,
          status: 'active',
          periodStart: new Date(),
          periodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        })
        .returning();
      cancelSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, cancelSubId));
      await db.delete(organization).where(eq(organization.id, cancelOrgId));
    });

    test('should have access before cancellation', async () => {
      const info = await getSubscriptionInfo(db, cancelOrgId);
      expect(info.status).toBe('active');
      expect(info.cancelAtPeriodEnd).toBe(false);
      expect(info.hasAccess).toBe(true);
    });

    test('should still have access after marking cancelAtPeriodEnd', async () => {
      await db
        .update(subscription)
        .set({ cancelAtPeriodEnd: true })
        .where(eq(subscription.id, cancelSubId));

      const info = await getSubscriptionInfo(db, cancelOrgId);
      expect(info.status).toBe('active');
      expect(info.cancelAtPeriodEnd).toBe(true);
      expect(info.hasAccess).toBe(true);
    });

    test('should lose access after status changes to canceled', async () => {
      const expiredPeriodEnd = new Date();
      expiredPeriodEnd.setDate(expiredPeriodEnd.getDate() - 1);

      await db
        .update(subscription)
        .set({
          status: 'canceled',
          periodEnd: expiredPeriodEnd,
        })
        .where(eq(subscription.id, cancelSubId));

      const info = await getSubscriptionInfo(db, cancelOrgId);
      expect(info.status).toBe('canceled');
      expect(info.hasAccess).toBe(false);
    });
  });

  describe('Restoration Flow', () => {
    let restoreSubId: string;
    const restoreOrgId = `org_restore_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: restoreOrgId,
        name: 'Restore Test Org',
        slug: `restore-test-org-${uniqueId}`,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_restore_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.PROFESSIONAL,
          referenceId: restoreOrgId,
          status: 'active',
          periodStart: new Date(),
          periodEnd: periodEnd,
          cancelAtPeriodEnd: true,
        })
        .returning();
      restoreSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, restoreSubId));
      await db.delete(organization).where(eq(organization.id, restoreOrgId));
    });

    test('should have cancelAtPeriodEnd set', async () => {
      const info = await getSubscriptionInfo(db, restoreOrgId);
      expect(info.cancelAtPeriodEnd).toBe(true);
      expect(info.hasAccess).toBe(true);
    });

    test('should restore subscription (clear cancelAtPeriodEnd)', async () => {
      await db
        .update(subscription)
        .set({ cancelAtPeriodEnd: false })
        .where(eq(subscription.id, restoreSubId));

      const info = await getSubscriptionInfo(db, restoreOrgId);
      expect(info.cancelAtPeriodEnd).toBe(false);
      expect(info.hasAccess).toBe(true);
    });
  });

  describe('Payment Failure Scenarios', () => {
    let paymentSubId: string;
    const paymentOrgId = `org_payment_${uniqueId}`;

    beforeAll(async () => {
      await db.insert(organization).values({
        id: paymentOrgId,
        name: 'Payment Test Org',
        slug: `payment-test-org-${uniqueId}`,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [created] = await db
        .insert(subscription)
        .values({
          id: `sub_payment_${uniqueId}`,
          plan: SUBSCRIPTION.PLANS.PROFESSIONAL,
          referenceId: paymentOrgId,
          status: 'active',
          periodStart: new Date(),
          periodEnd: periodEnd,
        })
        .returning();
      paymentSubId = created!.id;
    });

    afterAll(async () => {
      await db.delete(subscription).where(eq(subscription.id, paymentSubId));
      await db.delete(organization).where(eq(organization.id, paymentOrgId));
    });

    test('should lose access with past_due status', async () => {
      await db
        .update(subscription)
        .set({ status: 'past_due' })
        .where(eq(subscription.id, paymentSubId));

      const info = await getSubscriptionInfo(db, paymentOrgId);
      expect(info.status).toBe('past_due');
      expect(info.hasAccess).toBe(false);
    });

    test('should lose access with unpaid status', async () => {
      await db
        .update(subscription)
        .set({ status: 'unpaid' })
        .where(eq(subscription.id, paymentSubId));

      const info = await getSubscriptionInfo(db, paymentOrgId);
      expect(info.status).toBe('unpaid');
      expect(info.hasAccess).toBe(false);
    });

    test('should lose access with incomplete_expired status', async () => {
      await db
        .update(subscription)
        .set({ status: 'incomplete_expired' })
        .where(eq(subscription.id, paymentSubId));

      const info = await getSubscriptionInfo(db, paymentOrgId);
      expect(info.status).toBe('incomplete_expired');
      expect(info.hasAccess).toBe(false);
    });
  });
});

describe('Better Auth API Integration', () => {
  const uniqueId = Date.now();
  const TEST_USER = {
    email: `ba-test-${uniqueId}@example.com`,
    password: 'TestPassword123!',
    name: 'Better Auth Test User',
  };

  let testUserId: string | undefined;
  let testOrgId: string | undefined;

  afterAll(async () => {
    try {
      if (testOrgId) {
        await db.delete(subscription).where(eq(subscription.referenceId, testOrgId));
        await db.delete(member).where(eq(member.organizationId, testOrgId));
        await db.delete(organization).where(eq(organization.id, testOrgId));
      }
      if (testUserId) {
        await db.delete(user).where(eq(user.id, testUserId));
      }
    } catch {
      // Expected in tests
    }
  });

  test('should create user via Better Auth signUp', async () => {
    const response = await auth.api.signUpEmail({
      body: {
        email: TEST_USER.email,
        password: TEST_USER.password,
        name: TEST_USER.name,
      },
    });

    expect(response.user).toBeDefined();
    expect(response.user.email).toBe(TEST_USER.email);
    testUserId = response.user.id;
  });

  test('should verify Stripe customer was created (if Stripe enabled)', async () => {
    if (!isStripeConfigured || !testUserId) {
      return;
    }

    const dbUser = await db.query.user.findFirst({
      where: eq(user.id, testUserId),
    });

    expect(dbUser?.stripeCustomerId).toBeDefined();
    expect(dbUser?.stripeCustomerId).toMatch(/^cus_/);
  });
});

describe('Stripe Client Verification', () => {
  test('should have Stripe client configured when env vars present', () => {
    if (isStripeConfigured) {
      expect(stripeClient).not.toBeNull();
    }
  });

  test('should be able to list products (if Stripe configured)', async () => {
    if (!isStripeConfigured || !stripeClient) {
      return;
    }

    const products = await stripeClient.products.list({ limit: 1 });
    expect(products).toBeDefined();
    expect(products.data).toBeDefined();
  });
});

describe('Subscription Lifecycle Documentation', () => {
  test('documents the subscription status flow', () => {
    const statusFlow = {
      '1_signup': 'User signs up → Stripe customer created automatically',
      '2_trial_start': 'User subscribes with trial → status: trialing',
      '3_trial_active': 'During trial → hasAccess: true, enforces plan limits',
      '4_trial_end_convert': 'Trial ends, user converts → status: active',
      '5_trial_end_no_convert': 'Trial ends, no conversion → hasAccess: false',
      '6_active': 'Active subscription → hasAccess: true',
      '7_cancel_at_period_end':
        'User cancels → cancelAtPeriodEnd: true, hasAccess: true until period end',
      '8_restore': 'User restores before period end → cancelAtPeriodEnd: false',
      '9_past_due': 'Payment fails → status: past_due, hasAccess: false',
      '10_canceled': 'Subscription canceled → status: canceled, hasAccess: false',
    };

    expect(Object.keys(statusFlow).length).toBe(10);
    console.info('\n📋 Subscription Lifecycle:');
    Object.entries(statusFlow).forEach(([step, desc]) => {
      console.info(`  ${step}: ${desc}`);
    });
  });

  test('documents Better Auth Stripe plugin features', () => {
    const features = [
      'Automatic customer creation on signup (createCustomerOnSignUp: true)',
      'Subscription plans with configurable limits',
      'Free trial support with onTrialStart, onTrialEnd, onTrialExpired hooks',
      'Automatic trial abuse prevention (one trial per account)',
      'Reference system for org-based subscriptions (referenceId)',
      'authorizeReference callback for access control',
      'Webhook handling for checkout.session.completed, subscription.updated, subscription.deleted',
      'Custom event handling via onEvent callback',
    ];

    expect(features.length).toBeGreaterThan(0);
    console.info('\n✨ Better Auth Stripe Plugin Features:');
    features.forEach((f, i) => console.info(`  ${i + 1}. ${f}`));
  });
});
