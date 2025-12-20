import { stripe } from '@better-auth/stripe';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { openAPI, organization } from 'better-auth/plugins';
import { eq, inArray, isNotNull, or } from 'drizzle-orm';
import Stripe from 'stripe';

import { db } from '../db';
import { subscription } from '../db/schema';
import { ORGANIZATION, SUBSCRIPTION } from './constants';
import { sendEmail } from './email';
import { getOrganizationInviteTemplate, getVerificationEmailTemplate } from './email-templates';
import { env } from './env';
import { logger } from './logger';

const isGoogleOAuthEnabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const isStripeEnabled = !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);

async function hasUserEverHadTrial(userId: string): Promise<boolean> {
  const userTrialSubscription = await db.query.subscription.findFirst({
    where: (s, { eq, and }) =>
      and(eq(s.referenceId, userId), or(isNotNull(s.trialStart), eq(s.status, 'trialing'))),
    columns: { id: true },
  });

  if (userTrialSubscription) {
    return true;
  }

  const orgMemberships = await db.query.member.findMany({
    where: (m, { eq }) => eq(m.userId, userId),
    columns: { organizationId: true },
  });

  if (orgMemberships.length === 0) {
    return false;
  }

  const orgIds = orgMemberships.map((m) => m.organizationId);
  const orgTrialSubscription = await db.query.subscription.findFirst({
    where: (s, { and }) =>
      and(inArray(s.referenceId, orgIds), or(isNotNull(s.trialStart), eq(s.status, 'trialing'))),
    columns: { id: true },
  });

  return !!orgTrialSubscription;
}

const stripeClient = isStripeEnabled
  ? new Stripe(env.STRIPE_SECRET_KEY!, {
      apiVersion: '2025-12-15.clover',
    })
  : null;

export { stripeClient };

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      const emailTemplate = getVerificationEmailTemplate(
        user.name || user.email,
        url,
        user.image || undefined
      );
      await sendEmail(user.email, 'Verify Your Email - Naab App', emailTemplate);
    },
  },
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID || '',
      clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      enabled: isGoogleOAuthEnabled,
    },
  },
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.CORS_ORIGIN],
  plugins: [
    openAPI(),
    organization({
      allowUserToCreateOrganization: true,
      organizationLimit: ORGANIZATION.MAX_PER_USER,
      creatorRole: 'owner',
      membershipLimit: ORGANIZATION.MAX_MEMBERS,
      invitationExpiresIn: ORGANIZATION.INVITATION_EXPIRES_IN,
      requireEmailVerificationOnInvitation: true,
      async sendInvitationEmail(data) {
        const inviteUrl = `${env.BETTER_AUTH_URL}/accept-invitation/${data.id}`;
        const emailTemplate = getOrganizationInviteTemplate(
          data.inviter.user.name || data.inviter.user.email,
          data.organization.name,
          inviteUrl,
          data.inviter.user.image || undefined
        );
        await sendEmail(
          data.email,
          `You've been invited to join ${data.organization.name} - Naab App`,
          emailTemplate
        );
      },
      organizationHooks: {
        afterCreateOrganization: async ({ organization: org, user }) => {
          if (!isStripeEnabled || !stripeClient) {
            logger.info({
              event: 'organization_created_no_stripe',
              organizationId: org.id,
              userId: user.id,
              message: 'Stripe not enabled, skipping trial subscription creation',
            });
            return;
          }

          try {
            const userHadTrial = await hasUserEverHadTrial(user.id);

            if (userHadTrial) {
              logger.info({
                event: 'organization_created_trial_skipped',
                organizationId: org.id,
                userId: user.id,
                reason: 'User has already used a trial',
              });
              return;
            }

            const now = new Date();
            const trialEnd = new Date(
              now.getTime() + SUBSCRIPTION.DEFAULT_TRIAL_DAYS * 24 * 60 * 60 * 1000
            );

            await db.insert(subscription).values({
              id: crypto.randomUUID(),
              plan: SUBSCRIPTION.PLANS.STARTER,
              referenceId: org.id,
              stripeCustomerId: user.stripeCustomerId || null,
              status: 'trialing',
              trialStart: now,
              trialEnd: trialEnd,
              periodStart: now,
              periodEnd: trialEnd,
              createdAt: now,
              updatedAt: now,
            });

            logger.info({
              event: 'organization_trial_started',
              organizationId: org.id,
              userId: user.id,
              plan: SUBSCRIPTION.PLANS.STARTER,
              trialDays: SUBSCRIPTION.DEFAULT_TRIAL_DAYS,
              trialEnd: trialEnd.toISOString(),
            });
          } catch (error) {
            logger.error({
              event: 'organization_trial_creation_failed',
              organizationId: org.id,
              userId: user.id,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        },
      },
    }),
    ...(isStripeEnabled && stripeClient
      ? [
          stripe({
            stripeClient,
            stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET!,
            createCustomerOnSignUp: true,
            onCustomerCreate: async ({ stripeCustomer, user }) => {
              logger.info({
                event: 'stripe_customer_created',
                stripeCustomerId: stripeCustomer.id,
                userId: user.id,
              });
            },
            subscription: {
              enabled: true,
              plans: [
                {
                  name: SUBSCRIPTION.PLANS.STARTER,
                  priceId: env.STRIPE_STARTER_PRICE_ID || 'price_starter',
                  annualDiscountPriceId: env.STRIPE_STARTER_ANNUAL_PRICE_ID,
                  limits: SUBSCRIPTION.LIMITS.STARTER,
                  freeTrial: {
                    days: SUBSCRIPTION.DEFAULT_TRIAL_DAYS,
                    onTrialStart: async (subscription) => {
                      logger.info({
                        event: 'trial_started',
                        subscriptionId: subscription.id,
                        referenceId: subscription.referenceId,
                        plan: subscription.plan,
                        trialEnd: subscription.trialEnd,
                      });
                    },
                    onTrialEnd: async ({ subscription }) => {
                      logger.info({
                        event: 'trial_ended',
                        subscriptionId: subscription.id,
                        referenceId: subscription.referenceId,
                        plan: subscription.plan,
                      });
                    },
                    onTrialExpired: async (subscription) => {
                      logger.warn({
                        event: 'trial_expired',
                        subscriptionId: subscription.id,
                        referenceId: subscription.referenceId,
                        plan: subscription.plan,
                      });
                    },
                  },
                },
                {
                  name: SUBSCRIPTION.PLANS.PROFESSIONAL,
                  priceId: env.STRIPE_PROFESSIONAL_PRICE_ID || 'price_professional',
                  annualDiscountPriceId: env.STRIPE_PROFESSIONAL_ANNUAL_PRICE_ID,
                  limits: SUBSCRIPTION.LIMITS.PROFESSIONAL,
                },
                {
                  name: SUBSCRIPTION.PLANS.ENTERPRISE,
                  priceId: env.STRIPE_ENTERPRISE_PRICE_ID || 'price_enterprise',
                  annualDiscountPriceId: env.STRIPE_ENTERPRISE_ANNUAL_PRICE_ID,
                  limits: SUBSCRIPTION.LIMITS.ENTERPRISE,
                },
              ],
              authorizeReference: async ({ user, referenceId, action }) => {
                const memberRecord = await db.query.member.findFirst({
                  where: (m, { eq, and }) =>
                    and(eq(m.userId, user.id), eq(m.organizationId, referenceId)),
                });
                if (
                  action === 'upgrade-subscription' ||
                  action === 'cancel-subscription' ||
                  action === 'restore-subscription'
                ) {
                  return memberRecord?.role === 'owner' || memberRecord?.role === 'admin';
                }
                return !!memberRecord;
              },
              onSubscriptionComplete: async ({ subscription, plan, stripeSubscription }) => {
                logger.info({
                  event: 'subscription_complete',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: plan.name,
                  status: subscription.status,
                  stripeSubscriptionId: stripeSubscription?.id,
                });
              },
              onSubscriptionUpdate: async ({ subscription, event }) => {
                logger.info({
                  event: 'subscription_updated',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  status: subscription.status,
                  cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
                  stripeEvent: event.type,
                });
              },
              onSubscriptionCancel: async ({ subscription, cancellationDetails }) => {
                logger.info({
                  event: 'subscription_canceled',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  reason: cancellationDetails?.reason,
                  feedback: cancellationDetails?.feedback,
                });
              },
              onSubscriptionDeleted: async ({ subscription }) => {
                logger.info({
                  event: 'subscription_deleted',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                });
              },
            },
            onEvent: async (event) => {
              switch (event.type) {
                case 'invoice.paid':
                  logger.info({
                    event: 'invoice_paid',
                    invoiceId: event.data.object.id,
                    customerId: event.data.object.customer,
                    amountPaid: event.data.object.amount_paid,
                  });
                  break;
                case 'invoice.payment_failed':
                  logger.warn({
                    event: 'invoice_payment_failed',
                    invoiceId: event.data.object.id,
                    customerId: event.data.object.customer,
                  });
                  break;
                case 'customer.subscription.trial_will_end':
                  logger.info({
                    event: 'trial_will_end_soon',
                    subscriptionId: event.data.object.id,
                    customerId: event.data.object.customer,
                    trialEnd: event.data.object.trial_end,
                  });
                  break;
              }
            },
          }),
        ]
      : []),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
