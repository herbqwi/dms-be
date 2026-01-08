import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z
    .string()
    .default('3000')
    .transform((val) => val.toString()),
  HOST: z.string().default('localhost'),
  CORS_ORIGIN: z
    .string()
    .default('http://localhost:3000')
    .refine(
      (val) => {
        if (process.env.NODE_ENV === 'production' && (val === '*' || val.includes('localhost'))) {
          return false;
        }
        return true;
      },
      {
        message: 'CORS_ORIGIN must not be wildcard or localhost in production',
      }
    ),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, 'BETTER_AUTH_SECRET must be at least 32 characters')
    .refine(
      (val) => {
        if (process.env.NODE_ENV === 'production' && val.includes('change')) {
          return false;
        }
        return true;
      },
      {
        message: 'BETTER_AUTH_SECRET must be changed from default in production',
      }
    ),
  BETTER_AUTH_URL: z.url().default('http://localhost:3000'),
  AWS_SES_REGION: z.string().default('us-east-1'),
  AWS_SES_ACCESS_KEY_ID: z.string().optional(),
  AWS_SES_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_SES_FROM_EMAIL: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  STRIPE_STARTER_PRICE_ID: z.string().optional(),
  STRIPE_STARTER_ANNUAL_PRICE_ID: z.string().optional(),
  STRIPE_PROFESSIONAL_PRICE_ID: z.string().optional(),
  STRIPE_PROFESSIONAL_ANNUAL_PRICE_ID: z.string().optional(),
  STRIPE_ENTERPRISE_PRICE_ID: z.string().optional(),
  STRIPE_ENTERPRISE_ANNUAL_PRICE_ID: z.string().optional(),

  AWS_S3_REGION: z.string().optional(),
  AWS_S3_ACCESS_KEY_ID: z.string().optional(),
  AWS_S3_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
  AWS_S3_ENDPOINT: z.string().optional(),
  AWS_CLOUDFRONT_URL: z.string().optional(),
});

const parseEnv = () => {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    // Use console directly to avoid circular dependency with logger
    console.error('Invalid environment variables:');
    console.error(parsed.error.issues);
    throw new Error('Invalid environment variables');
  }

  return parsed.data;
};

export const env = parseEnv();

export type Env = z.infer<typeof envSchema>;
