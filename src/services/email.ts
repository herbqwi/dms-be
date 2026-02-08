import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

import { env } from '../config/env';
import { logger } from '../config/logger';

let sesClient: SESv2Client | null = null;

const getSESClient = () => {
  if (!sesClient && env.AWS_SES_ACCESS_KEY_ID && env.AWS_SES_SECRET_ACCESS_KEY) {
    sesClient = new SESv2Client({
      region: env.AWS_SES_REGION,
      credentials: {
        accessKeyId: env.AWS_SES_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SES_SECRET_ACCESS_KEY,
      },
    });
  }
  return sesClient;
};

export const isEmailConfigured = (): boolean => {
  return !!(env.AWS_SES_ACCESS_KEY_ID && env.AWS_SES_SECRET_ACCESS_KEY && env.AWS_SES_FROM_EMAIL);
};

const formatFromEmail = (fromEmail: string): string => {
  const emailWithNameRegex = /^"?([^"<]+)"?\s*<([^>]+)>$/;
  const match = fromEmail.match(emailWithNameRegex);

  if (match) {
    const displayName = match[1]?.trim();
    const email = match[2]?.trim();
    if (displayName && email) {
      return `"${displayName}" <${email}>`;
    }
    if (email) {
      return email;
    }
  }

  return fromEmail;
};

const extractInviteUrl = (html: string): string | null => {
  const urlMatch = html.match(/href="([^"]*accept-invitation[^"]*)"/);
  return urlMatch?.[1] ?? null;
};

export const sendEmail = async (to: string, subject: string, html: string): Promise<void> => {
  const client = getSESClient();

  if (!client || !env.AWS_SES_FROM_EMAIL) {
    if (env.NODE_ENV === 'development') {
      logger.warn('='.repeat(80));
      logger.warn('[DEV MODE] AWS SES not configured - Email NOT sent!');
      logger.warn(`To: ${to}`);
      logger.warn(`Subject: ${subject}`);
      const inviteUrl = extractInviteUrl(html);
      if (inviteUrl) {
        logger.warn(`Invitation URL: ${inviteUrl}`);
      }
      logger.warn('='.repeat(80));
      logger.warn(
        'To enable email sending, set AWS_SES_ACCESS_KEY_ID, AWS_SES_SECRET_ACCESS_KEY, and AWS_SES_FROM_EMAIL'
      );
      return;
    }
    const errorMessage =
      'AWS SES not configured. Please set AWS_SES_ACCESS_KEY_ID, AWS_SES_SECRET_ACCESS_KEY, and AWS_SES_FROM_EMAIL environment variables.';
    logger.error(errorMessage);
    throw new Error(errorMessage);
  }

  try {
    const formattedFrom = formatFromEmail(env.AWS_SES_FROM_EMAIL);

    const command = new SendEmailCommand({
      FromEmailAddress: formattedFrom,
      Destination: {
        ToAddresses: [to],
      },
      Content: {
        Simple: {
          Subject: {
            Data: subject,
            Charset: 'UTF-8',
          },
          Body: {
            Html: {
              Data: html,
              Charset: 'UTF-8',
            },
          },
        },
      },
    });

    await client.send(command);
    logger.info(`Email sent successfully to ${to}`);
  } catch (error) {
    logger.error('Failed to send email:', error);
    throw error;
  }
};
