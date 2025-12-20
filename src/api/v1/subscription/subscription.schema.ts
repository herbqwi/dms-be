import { z } from '@hono/zod-openapi';

export const subscriptionStatusSchema = z.enum([
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'unpaid',
  'paused',
  'none',
]);

export const subscriptionPlanSchema = z.enum(['STARTER', 'PROFESSIONAL', 'ENTERPRISE']);

export const subscriptionLimitsSchema = z.object({
  maxBranches: z.number().openapi({ example: 3 }),
  maxDentists: z.number().openapi({ example: 15 }),
  maxPatients: z.number().openapi({ example: 2000 }),
  maxAppointmentsPerMonth: z.number().openapi({ example: 2000 }),
  maxStorageMb: z.number().openapi({ example: 10240 }),
  maxTeamMembers: z.number().openapi({ example: 15 }),
});

export const currentUsageSchema = z.object({
  branches: z.number().openapi({ example: 2 }),
  dentists: z.number().openapi({ example: 5 }),
  patients: z.number().openapi({ example: 150 }),
  appointmentsThisMonth: z.number().openapi({ example: 87 }),
  teamMembers: z.number().openapi({ example: 4 }),
});

export const subscriptionInfoResponseSchema = z.object({
  plan: subscriptionPlanSchema.openapi({ example: 'PROFESSIONAL' }),
  status: subscriptionStatusSchema.openapi({ example: 'active' }),
  limits: subscriptionLimitsSchema,
  usage: currentUsageSchema,
  trialEnd: z.string().nullable().openapi({ example: '2024-01-15T00:00:00.000Z' }),
  periodEnd: z.string().nullable().openapi({ example: '2024-02-15T00:00:00.000Z' }),
  cancelAtPeriodEnd: z.boolean().openapi({ example: false }),
  stripeSubscriptionId: z.string().nullable().optional().openapi({ example: 'sub_1234567890' }),
  isTrialExpired: z.boolean().openapi({ example: false }),
  isInGracePeriod: z.boolean().openapi({ example: false }),
  gracePeriodEnd: z.string().nullable().openapi({ example: '2024-02-18T00:00:00.000Z' }),
  hasAccess: z.boolean().openapi({ example: true }),
});

export const usageResponseSchema = z.object({
  branches: z.object({
    used: z.number().openapi({ example: 2 }),
    limit: z.number().openapi({ example: 3 }),
    remaining: z.number().openapi({ example: 1 }),
    unlimited: z.boolean().openapi({ example: false }),
    percentUsed: z.number().openapi({ example: 66.67 }),
  }),
  dentists: z.object({
    used: z.number().openapi({ example: 5 }),
    limit: z.number().openapi({ example: 15 }),
    remaining: z.number().openapi({ example: 10 }),
    unlimited: z.boolean().openapi({ example: false }),
    percentUsed: z.number().openapi({ example: 33.33 }),
  }),
  patients: z.object({
    used: z.number().openapi({ example: 150 }),
    limit: z.number().openapi({ example: 2000 }),
    remaining: z.number().openapi({ example: 1850 }),
    unlimited: z.boolean().openapi({ example: false }),
    percentUsed: z.number().openapi({ example: 7.5 }),
  }),
  appointmentsThisMonth: z.object({
    used: z.number().openapi({ example: 87 }),
    limit: z.number().openapi({ example: 2000 }),
    remaining: z.number().openapi({ example: 1913 }),
    unlimited: z.boolean().openapi({ example: false }),
    percentUsed: z.number().openapi({ example: 4.35 }),
  }),
  teamMembers: z.object({
    used: z.number().openapi({ example: 4 }),
    limit: z.number().openapi({ example: 15 }),
    remaining: z.number().openapi({ example: 11 }),
    unlimited: z.boolean().openapi({ example: false }),
    percentUsed: z.number().openapi({ example: 26.67 }),
  }),
});

export const planInfoSchema = z.object({
  id: z.string().openapi({ example: 'professional' }),
  name: z.string().openapi({ example: 'Professional' }),
  limits: subscriptionLimitsSchema,
});

export const plansResponseSchema = z.object({
  plans: z.array(planInfoSchema),
  currentPlan: subscriptionPlanSchema.nullable(),
});

export type SubscriptionInfoResponse = z.infer<typeof subscriptionInfoResponseSchema>;
export type UsageResponse = z.infer<typeof usageResponseSchema>;
export type PlansResponse = z.infer<typeof plansResponseSchema>;
