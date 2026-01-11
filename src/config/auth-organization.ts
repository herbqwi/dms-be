import { organization } from 'better-auth/plugins';

import { db } from '../db';
import { subscription } from '../db/schema';
import { hasUserEverHadTrial } from './auth-helpers';
import { isStripeEnabled, stripeClient } from './auth-stripe';
import { ORGANIZATION, SUBSCRIPTION } from './constants';
import { sendEmail } from './email';
import { getOrganizationInviteTemplate } from './email-templates';
import { env } from './env';
import { logger } from './logger';

export function createOrganizationPlugin() {
  return organization({
    allowUserToCreateOrganization: true,
    organizationLimit: ORGANIZATION.MAX_PER_USER,
    creatorRole: 'owner',
    membershipLimit: ORGANIZATION.MAX_MEMBERS,
    invitationExpiresIn: ORGANIZATION.INVITATION_EXPIRES_IN,
    requireEmailVerificationOnInvitation: true,
    async sendInvitationEmail(data) {
      const primaryOrigin = env.CORS_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:3000';
      const inviteUrl = new URL(`/accept-invitation/${data.id}`, primaryOrigin).toString();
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
  });
}
