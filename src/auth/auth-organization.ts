import { organization } from 'better-auth/plugins';
import { and, eq } from 'drizzle-orm';

import { BRANCH, CURRENCY, ORGANIZATION, SUBSCRIPTION } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { db } from '../db';
import {
  branch,
  dentist,
  invitation,
  member,
  organization as organizationTable,
  subscription,
} from '../db/schema';
import { triggerPermissionChangedNotificationByUserId } from '../lib/notification-triggers';
import { sendEmail } from '../services/email';
import { getOrganizationInviteTemplate } from '../services/email-templates';
import { isStripeEnabled, stripeClient } from './auth-stripe';

export function createOrganizationPlugin() {
  return organization({
    allowUserToCreateOrganization: true,
    organizationLimit: ORGANIZATION.MAX_PER_USER,
    creatorRole: 'owner',
    membershipLimit: ORGANIZATION.MAX_MEMBERS,
    invitationExpiresIn: ORGANIZATION.INVITATION_EXPIRES_IN,
    requireEmailVerificationOnInvitation: true,
    cancelPendingInvitationsOnReInvite: true,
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
        `You've been invited to join ${data.organization.name} - Naab`,
        emailTemplate
      );
    },
    organizationHooks: {
      beforeCreateOrganization: async ({ organization: orgInput }) => {
        const orgName = orgInput.name || 'organization';
        const baseSlug =
          orgInput.slug ||
          orgName
            .toLowerCase()
            .trim()
            .replace(/[\s_]+/g, '-')
            .replace(/[^\w-]/g, '')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '');
        const uniqueSuffix = crypto.randomUUID().slice(0, 8);
        const uniqueSlug = `${baseSlug}-${uniqueSuffix}`;
        return {
          data: {
            ...orgInput,
            name: orgName,
            slug: uniqueSlug,
          },
        };
      },
      afterCreateOrganization: async ({ organization: org, user }) => {
        try {
          await db.transaction(async (tx) => {
            await tx
              .update(organizationTable)
              .set({ currency: CURRENCY.DEFAULT })
              .where(eq(organizationTable.id, org.id));

            const ownerMember = await tx.query.member.findFirst({
              where: and(eq(member.userId, user.id), eq(member.organizationId, org.id)),
              columns: { id: true },
            });

            if (ownerMember) {
              await tx.insert(dentist).values({
                memberId: ownerMember.id,
              });
            }

            logger.info({
              event: 'dentist_created_for_owner',
              organizationId: org.id,
              userId: user.id,
            });

            await tx.insert(branch).values({
              name: org.name,
              code: BRANCH.DEFAULT_CODE,
              isMain: true,
              isActive: true,
              organizationId: org.id,
            });

            logger.info({
              event: 'default_branch_created',
              organizationId: org.id,
            });
          });
        } catch (error) {
          logger.error({
            event: 'organization_setup_failed',
            organizationId: org.id,
            userId: user.id,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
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
      afterAcceptInvitation: async ({ organization: org, user }) => {
        try {
          const inviteeMember = await db.query.member.findFirst({
            where: and(eq(member.userId, user.id), eq(member.organizationId, org.id)),
            columns: { id: true },
          });

          if (inviteeMember) {
            await db.insert(dentist).values({
              memberId: inviteeMember.id,
            });
          }

          logger.info({
            event: 'dentist_created_from_invitation',
            organizationId: org.id,
            userId: user.id,
          });
        } catch (error) {
          logger.error({
            event: 'dentist_creation_from_invitation_failed',
            organizationId: org.id,
            userId: user.id,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
      afterAddMember: async ({ member: _newMember, user, organization: org }) => {
        try {
          const result = await db
            .update(invitation)
            .set({ status: 'canceled' })
            .where(
              and(
                eq(invitation.email, user.email.toLowerCase()),
                eq(invitation.organizationId, org.id),
                eq(invitation.status, 'pending')
              )
            )
            .returning({ id: invitation.id });

          if (result.length > 0) {
            logger.info({
              event: 'pending_invitations_cancelled_on_member_add',
              organizationId: org.id,
              userId: user.id,
              email: user.email,
              cancelledCount: result.length,
            });
          }
        } catch (error) {
          logger.error({
            event: 'pending_invitations_cancellation_failed',
            organizationId: org.id,
            userId: user.id,
            email: user.email,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
      afterUpdateMemberRole: async ({ member: updatedMember, previousRole, organization: org }) => {
        const newRole = updatedMember.role;
        const userId = updatedMember.userId;
        const memberId = updatedMember.id;
        const organizationId = org.id;

        if (newRole === 'dentist' && previousRole !== 'dentist') {
          try {
            const existingDentist = await db
              .select({ id: dentist.id })
              .from(dentist)
              .where(eq(dentist.memberId, memberId))
              .limit(1);

            if (existingDentist.length === 0) {
              await db.insert(dentist).values({
                memberId,
              });

              logger.info({
                event: 'dentist_created_from_role_change',
                organizationId,
                userId,
                previousRole,
                newRole,
              });
            } else {
              logger.info({
                event: 'dentist_already_exists_on_role_change',
                organizationId,
                userId,
                newRole,
              });
            }
          } catch (error) {
            logger.error({
              event: 'dentist_creation_from_role_change_failed',
              organizationId,
              userId,
              newRole,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }

        if (previousRole === 'dentist' && newRole !== 'dentist') {
          try {
            await db.delete(dentist).where(eq(dentist.memberId, memberId));

            logger.info({
              event: 'dentist_removed_from_role_change',
              organizationId,
              userId,
              previousRole,
              newRole,
            });
          } catch (error) {
            logger.error({
              event: 'dentist_removal_from_role_change_failed',
              organizationId,
              userId,
              previousRole,
              newRole,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }

        triggerPermissionChangedNotificationByUserId(db, userId, organizationId);
      },
    },
  });
}
