import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

import { env } from './env';
import { logger } from './logger';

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

export const sendEmail = async (to: string, subject: string, html: string): Promise<void> => {
  const client = getSESClient();

  if (!client || !env.AWS_SES_FROM_EMAIL) {
    logger.warn('AWS SES not configured, skipping email send');
    return;
  }

  try {
    const command = new SendEmailCommand({
      FromEmailAddress: env.AWS_SES_FROM_EMAIL,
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
