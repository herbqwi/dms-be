import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP, openAPI, twoFactor } from 'better-auth/plugins';

import { db } from '../db';
import { createOrganizationPlugin } from './auth-organization';
import { createStripePlugin, stripeClient } from './auth-stripe';
import { sendEmail } from './email';
import { get2FAOtpEmailTemplate, getOtpVerificationEmailTemplate, getVerificationEmailTemplate } from './email-templates';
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
      await sendEmail(user.email, 'Verify Your Email - Naab', emailTemplate);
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
  plugins: [
    openAPI(),
    emailOTP({
      otpLength: 5,
      expiresIn: 300,
      sendVerificationOTP: async ({ email, otp, type }) => {
        const emailTemplate = getOtpVerificationEmailTemplate(
          email.split('@')[0] || email,
          otp,
          type,
          undefined
        );
        const subjectMap = {
          'sign-in': 'Sign In Verification Code - Naab',
          'email-verification': 'Verify Your Email - Naab',
          'forget-password': 'Reset Your Password - Naab',
        };
        await sendEmail(email, subjectMap[type], emailTemplate);
      },
    }),
    twoFactor({
      issuer: 'Naab',
      otpOptions: {
        sendOTP: async ({ user, otp }) => {
          const emailTemplate = get2FAOtpEmailTemplate(
            user.name || user.email,
            otp,
            user.image || undefined
          );
          await sendEmail(user.email, 'Two-Factor Authentication Code - Naab', emailTemplate);
        },
      },
    }),
    createOrganizationPlugin(),
    ...createStripePlugin(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
