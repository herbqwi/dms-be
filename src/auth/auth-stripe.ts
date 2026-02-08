import { stripe } from '@better-auth/stripe';
import type { BetterAuthPlugin } from 'better-auth';
import Stripe from 'stripe';

import { SUBSCRIPTION } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { db } from '../db';
import { subscriptionEvents } from '../lib/subscription-events';

export const hasStripeSecretKey = !!env.STRIPE_SECRET_KEY;
export const hasStripeWebhookSecret = !!env.STRIPE_WEBHOOK_SECRET;
export const isStripeEnabled = hasStripeSecretKey && hasStripeWebhookSecret;
export const isStripePartiallyEnabled = hasStripeSecretKey;

export const stripeClient = hasStripeSecretKey
  ? new Stripe(env.STRIPE_SECRET_KEY!, {
      apiVersion: '2025-12-15.clover',
    })
  : null;

export function createStripePlugin(): BetterAuthPlugin[] {
  if (!hasStripeSecretKey) {
    logger.warn({
      event: 'stripe_plugin_disabled',
      reason: 'STRIPE_SECRET_KEY not configured',
      message: 'Stripe subscription endpoints will not be available',
    });
    return [];
  }

  if (!hasStripeWebhookSecret) {
    logger.warn({
      event: 'stripe_plugin_disabled',
      reason: 'STRIPE_WEBHOOK_SECRET not configured',
      message:
        'Stripe subscription endpoints will not be available. Run "stripe listen --forward-to localhost:5050/api/auth/stripe/webhook" and add the webhook secret to .env',
    });
    return [];
  }

  logger.info({
    event: 'stripe_plugin_enabled',
    message: 'Stripe subscription endpoints are available at /api/auth/subscription/*',
  });

  return [
    stripe({
      stripeClient: stripeClient!,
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
                subscriptionEvents.emit('trial_started', {
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: subscription.plan,
                  status: subscription.status,
                  metadata: { trialEnd: subscription.trialEnd },
                });
              },
              onTrialEnd: async ({ subscription }) => {
                logger.info({
                  event: 'trial_ended',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: subscription.plan,
                });
                subscriptionEvents.emit('trial_ended', {
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: subscription.plan,
                  status: subscription.status,
                });
              },
              onTrialExpired: async (subscription) => {
                logger.warn({
                  event: 'trial_expired',
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: subscription.plan,
                });
                subscriptionEvents.emit('trial_expired', {
                  subscriptionId: subscription.id,
                  referenceId: subscription.referenceId,
                  plan: subscription.plan,
                  status: subscription.status,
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
          subscriptionEvents.emit('subscription_activated', {
            subscriptionId: subscription.id,
            referenceId: subscription.referenceId,
            plan: plan.name,
            status: subscription.status,
            metadata: { stripeSubscriptionId: stripeSubscription?.id },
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
          subscriptionEvents.emit('subscription_updated', {
            subscriptionId: subscription.id,
            referenceId: subscription.referenceId,
            status: subscription.status,
            metadata: {
              cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
              stripeEvent: event.type,
            },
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
          subscriptionEvents.emit('subscription_canceled', {
            subscriptionId: subscription.id,
            referenceId: subscription.referenceId,
            status: 'canceled',
            metadata: {
              reason: cancellationDetails?.reason,
              feedback: cancellationDetails?.feedback,
            },
          });
        },
        onSubscriptionDeleted: async ({ subscription }) => {
          logger.info({
            event: 'subscription_deleted',
            subscriptionId: subscription.id,
            referenceId: subscription.referenceId,
          });
          subscriptionEvents.emit('subscription_deleted', {
            subscriptionId: subscription.id,
            referenceId: subscription.referenceId,
          });
        },
      },
      onEvent: async (event) => {
        logger.info({
          event: 'stripe_webhook_received',
          eventType: event.type,
          eventId: event.id,
          livemode: event.livemode,
        });

        switch (event.type) {
          case 'checkout.session.completed': {
            const session = event.data.object;
            logger.info({
              event: 'checkout_session_completed',
              sessionId: session.id,
              customerId: session.customer,
              subscriptionId: session.subscription,
              paymentStatus: session.payment_status,
              mode: session.mode,
            });
            break;
          }
          case 'customer.subscription.created': {
            const createdSub = event.data.object as Stripe.Subscription;
            logger.info({
              event: 'stripe_subscription_created',
              subscriptionId: createdSub.id,
              customerId: createdSub.customer,
              status: createdSub.status,
              currentPeriodEnd: (createdSub as unknown as Record<string, unknown>)[
                'current_period_end'
              ] as number | undefined,
            });
            break;
          }
          case 'customer.subscription.updated': {
            const updatedSub = event.data.object as Stripe.Subscription;
            logger.info({
              event: 'stripe_subscription_updated',
              subscriptionId: updatedSub.id,
              customerId: updatedSub.customer,
              status: updatedSub.status,
              cancelAtPeriodEnd: updatedSub.cancel_at_period_end,
              currentPeriodEnd: (updatedSub as unknown as Record<string, unknown>)[
                'current_period_end'
              ] as number | undefined,
            });
            break;
          }
          case 'customer.subscription.deleted': {
            const deletedSub = event.data.object;
            logger.info({
              event: 'stripe_subscription_deleted',
              subscriptionId: deletedSub.id,
              customerId: deletedSub.customer,
              status: deletedSub.status,
            });
            break;
          }
          case 'invoice.paid': {
            const paidInvoice = event.data.object;
            const paidSubscriptionId =
              'subscription' in paidInvoice ? paidInvoice.subscription : null;
            logger.info({
              event: 'invoice_paid',
              invoiceId: paidInvoice.id,
              customerId: paidInvoice.customer,
              amountPaid: paidInvoice.amount_paid,
            });
            if (paidSubscriptionId) {
              const subscriptionRecord = await db.query.subscription.findFirst({
                where: (s, { eq }) => eq(s.stripeSubscriptionId, String(paidSubscriptionId)),
                columns: { referenceId: true },
              });
              if (subscriptionRecord) {
                subscriptionEvents.emit('payment_succeeded', {
                  subscriptionId: String(paidSubscriptionId),
                  referenceId: subscriptionRecord.referenceId,
                  metadata: {
                    invoiceId: paidInvoice.id,
                    amountPaid: paidInvoice.amount_paid,
                  },
                });
              }
            }
            break;
          }
          case 'invoice.payment_failed': {
            const failedInvoice = event.data.object;
            const failedSubscriptionId =
              'subscription' in failedInvoice ? failedInvoice.subscription : null;
            logger.warn({
              event: 'invoice_payment_failed',
              invoiceId: failedInvoice.id,
              customerId: failedInvoice.customer,
            });
            if (failedSubscriptionId) {
              const subscriptionRecord = await db.query.subscription.findFirst({
                where: (s, { eq }) => eq(s.stripeSubscriptionId, String(failedSubscriptionId)),
                columns: { referenceId: true },
              });
              if (subscriptionRecord) {
                subscriptionEvents.emit('payment_failed', {
                  subscriptionId: String(failedSubscriptionId),
                  referenceId: subscriptionRecord.referenceId,
                  metadata: {
                    invoiceId: failedInvoice.id,
                  },
                });
              }
            }
            break;
          }
          case 'customer.subscription.trial_will_end': {
            const trialSub = event.data.object;
            logger.info({
              event: 'trial_will_end_soon',
              subscriptionId: trialSub.id,
              customerId: trialSub.customer,
              trialEnd: trialSub.trial_end,
            });
            const trialSubRecord = await db.query.subscription.findFirst({
              where: (s, { eq }) => eq(s.stripeSubscriptionId, trialSub.id),
              columns: { referenceId: true },
            });
            if (trialSubRecord) {
              subscriptionEvents.emit('trial_ending_soon', {
                subscriptionId: trialSub.id,
                referenceId: trialSubRecord.referenceId,
                metadata: {
                  trialEnd: trialSub.trial_end,
                },
              });
            }
            break;
          }
        }
      },
    }),
  ];
}
