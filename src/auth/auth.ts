import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { emailOTP, openAPI, twoFactor } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';

import { ERROR_CODES } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { db } from '../db';
import { user } from '../db/schema/auth.schema';
import { sendEmail } from '../services/email';
import {
  get2FAOtpEmailTemplate,
  getOtpVerificationEmailTemplate,
  getVerificationEmailTemplate,
} from '../services/email-templates';
import { downloadAndUploadImage } from '../services/storage';
import { createOrganizationPlugin } from './auth-organization';
import { createStripePlugin, stripeClient } from './auth-stripe';

const sendEmailSafe = async (to: string, subject: string, html: string): Promise<void> => {
  try {
    await sendEmail(to, subject, html);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Email delivery failed in auth flow', { to, subject, error: message });
    throw new APIError('INTERNAL_SERVER_ERROR', {
      message: ERROR_CODES.EMAIL_DELIVERY_FAILED,
    });
  }
};

export { stripeClient };

const isGoogleOAuthEnabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const isFacebookOAuthEnabled = !!(env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET);

export function generateInvitationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
  }),
  databaseHooks: {
    account: {
      create: {
        after: async (account) => {
          if (account.providerId === 'google' || account.providerId === 'facebook') {
            try {
              await db
                .update(user)
                .set({ emailVerified: true })
                .where(eq(user.id, account.userId));
              logger.info('Auto-verified email for social login user', {
                userId: account.userId,
                provider: account.providerId,
              });
            } catch (error) {
              logger.error('Failed to auto-verify email for social login user', {
                userId: account.userId,
                provider: account.providerId,
                error: error instanceof Error ? error.message : 'Unknown error',
              });
            }
          }
        },
      },
    },
    user: {
      create: {
        after: async (createdUser) => {
          if (!createdUser.image) {
            return;
          }

          const isFacebookDefaultAvatar = createdUser.image.includes(
            'platform-lookaside.fbsbx.com/platform/profilepic'
          );

          if (isFacebookDefaultAvatar) {
            await db.update(user).set({ image: null }).where(eq(user.id, createdUser.id));
            logger.info('Cleared Facebook default avatar for user', {
              userId: createdUser.id,
            });
            return;
          }

          const isSocialProviderImage =
            createdUser.image.includes('facebook.com') ||
            createdUser.image.includes('fbcdn.net') ||
            createdUser.image.includes('googleusercontent.com') ||
            createdUser.image.includes('graph.facebook.com');

          if (!isSocialProviderImage) {
            return;
          }

          try {
            const uploadedImageUrl = await downloadAndUploadImage(createdUser.image, {
              folder: `users/${createdUser.id}`,
              fileName: 'avatar',
              resize: 'medium',
              outputFormat: 'webp',
            });

            if (uploadedImageUrl) {
              await db
                .update(user)
                .set({ image: uploadedImageUrl })
                .where(eq(user.id, createdUser.id));
              logger.info('Uploaded social provider image to S3', {
                userId: createdUser.id,
                originalUrl: createdUser.image,
                newUrl: uploadedImageUrl,
              });
            }
          } catch (error) {
            logger.error('Failed to upload social provider image', {
              userId: createdUser.id,
              imageUrl: createdUser.image,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        },
      },
    },
  },
  user: {
    deleteUser: {
      enabled: true,
    },
    additionalFields: {
      invitationCode: {
        type: 'string',
        unique: true,
        input: false,
        defaultValue: generateInvitationCode,
      },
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
      await sendEmailSafe(user.email, 'Verify Your Email - Naab', emailTemplate);
    },
  },
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID || '',
      clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      enabled: isGoogleOAuthEnabled,
    },
    facebook: {
      clientId: env.FACEBOOK_CLIENT_ID || '',
      clientSecret: env.FACEBOOK_CLIENT_SECRET || '',
      enabled: isFacebookOAuthEnabled,
    },
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ['google', 'facebook'],
    },
  },
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
  advanced: {
    crossSubDomainCookies: {
      enabled: env.NODE_ENV === 'production',
      domain: env.NODE_ENV === 'production' ? '.naab-app.com' : undefined,
    },
    defaultCookieAttributes: {
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: env.NODE_ENV === 'production',
      httpOnly: true,
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email') {
        return;
      }
      const email = (ctx.body as { email?: string })?.email;
      if (!email) {
        return;
      }
      try {
        const existingUsers = await db.select().from(user).where(eq(user.email, email)).limit(1);
        const existingUser = existingUsers[0];
        if (!existingUser) {
          return;
        }
        if (existingUser.emailVerified) {
          return;
        }
        await db.delete(user).where(eq(user.id, existingUser.id));
        logger.info('Deleted unverified user to allow email reclaim', {
          email: existingUser.email,
        });
      } catch (error) {
        logger.error('Error checking/deleting unverified user during sign-up', {
          email,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (!ctx.path.startsWith('/callback/')) {
        return;
      }
      const sessionUser = ctx.context.newSession?.user || ctx.context.session?.user;
      if (!sessionUser?.id) {
        return;
      }
      if (sessionUser.emailVerified) {
        return;
      }
      try {
        await db
          .update(user)
          .set({ emailVerified: true })
          .where(eq(user.id, sessionUser.id));
        logger.info('Auto-verified email for social login user on callback', {
          userId: sessionUser.id,
          email: sessionUser.email,
        });
      } catch (error) {
        logger.error('Failed to auto-verify email on social callback', {
          userId: sessionUser.id,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }),
  },
  plugins: [
    openAPI(),
    emailOTP({
      otpLength: 5,
      expiresIn: 300,
      sendVerificationOTP: async ({ email, otp, type }) => {
        const existingUser = await db
          .select({ name: user.name, image: user.image })
          .from(user)
          .where(eq(user.email, email))
          .limit(1)
          .then((rows) => rows[0]);
        const userName = existingUser?.name || email.split('@')[0] || email;
        const userImage = existingUser?.image || undefined;
        const emailTemplate = getOtpVerificationEmailTemplate(userName, otp, type, userImage);
        const subjectMap = {
          'sign-in': 'Sign In Verification Code - Naab',
          'email-verification': 'Verify Your Email - Naab',
          'forget-password': 'Reset Your Password - Naab',
        };
        await sendEmailSafe(email, subjectMap[type], emailTemplate);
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
          await sendEmailSafe(user.email, 'Two-Factor Authentication Code - Naab', emailTemplate);
        },
      },
    }),
    createOrganizationPlugin(),
    ...createStripePlugin(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
