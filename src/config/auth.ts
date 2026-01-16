import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthMiddleware } from 'better-auth/api';
import { emailOTP, openAPI } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';

import { db } from '../db';
import { user } from '../db/schema/auth.schema';
import { createOrganizationPlugin } from './auth-organization';
import { createStripePlugin, stripeClient } from './auth-stripe';
import { sendEmail } from './email';
import { getOtpVerificationEmailTemplate, getVerificationEmailTemplate } from './email-templates';
import { env } from './env';

export { stripeClient };

const isGoogleOAuthEnabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
  }),
  user: {
    deleteUser: {
      enabled: true,
    },
  },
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
  trustedOrigins: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
  advanced: {
    crossSubDomainCookies: {
      enabled: env.NODE_ENV === 'production',
    },
    defaultCookieAttributes: {
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: env.NODE_ENV === 'production',
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email') {
        return;
      }
      const email = ctx.body?.email;
      if (!email) return;
      const existingUser = await db
        .select({ id: user.id, emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.email, email))
        .limit(1);
      if (existingUser.length > 0 && !existingUser[0].emailVerified) {
        await db.delete(user).where(eq(user.id, existingUser[0].id));
      }
    }),
  },
  plugins: [
    openAPI(),
    emailOTP({
      otpLength: 5,
      expiresIn: 300, // 5 minutes
      sendVerificationOTP: async ({ email, otp, type }) => {
        const emailTemplate = getOtpVerificationEmailTemplate(
          email.split('@')[0] || email,
          otp,
          type,
          undefined
        );

        const subjectMap = {
          'sign-in': 'Sign In Verification Code - Naab App',
          'email-verification': 'Verify Your Email - Naab App',
          'forget-password': 'Reset Your Password - Naab App',
        };

        await sendEmail(email, subjectMap[type], emailTemplate);
      },
    }),
    createOrganizationPlugin(),
    ...createStripePlugin(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
