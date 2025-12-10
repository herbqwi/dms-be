import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { openAPI, organization } from 'better-auth/plugins';

import { db } from '../db';
import { ORGANIZATION } from './constants';
import { sendEmail } from './email';
import { getOrganizationInviteTemplate, getVerificationEmailTemplate } from './email-templates';
import { env } from './env';

const isGoogleOAuthEnabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendVerificationEmail: async ({
      user,
      url,
    }: {
      user: { id: string; email: string; name?: string };
      url: string;
    }) => {
      const emailTemplate = getVerificationEmailTemplate(user.name || user.email, url);
      await sendEmail(user.email, 'Verify Your Email - DMS', emailTemplate);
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
          inviteUrl
        );
        await sendEmail(
          data.email,
          `You've been invited to join ${data.organization.name} - DMS`,
          emailTemplate
        );
      },
    }),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
