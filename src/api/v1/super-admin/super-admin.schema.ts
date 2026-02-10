import { z } from '@hono/zod-openapi';

export const superAdminStatsResponseSchema = z.object({
  totalUsers: z.number().int(),
  freeTrialUsers: z.number().int(),
  totalPatients: z.number().int(),
  totalCashManaged: z
    .number()
    .int()
    .describe('Total paid amount from all invoices in agorot/cents'),
});

export const userChartPeriodEnum = z.enum(['weekly', 'monthly']);

export const userChartQuerySchema = z.object({
  period: userChartPeriodEnum.default('weekly'),
});

export const userChartDataPointSchema = z.object({
  periodStart: z.string(),
  periodEnd: z.string(),
  label: z.string(),
  count: z.number().int(),
});

export const userChartResponseSchema = z.object({
  data: z.array(userChartDataPointSchema),
  total: z.number().int(),
});

export const usersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
});

export const userItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  isSuperAdmin: z.boolean(),
  emailVerified: z.boolean(),
  clinicsCount: z.number().int(),
  createdAt: z.string(),
});

export const usersListResponseSchema = z.object({
  data: z.array(userItemSchema),
  pagination: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
});

export const userIdParamSchema = z.object({
  userId: z.string(),
});

export const toggleSuperAdminResponseSchema = z.object({
  id: z.string(),
  isSuperAdmin: z.boolean(),
});

export const clinicsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
});

export const clinicItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().nullable(),
  ownerName: z.string(),
  ownerEmail: z.string(),
  subscriptionPlan: z.string().nullable(),
  subscriptionStatus: z.string().nullable(),
  membersCount: z.number().int(),
  patientsCount: z.number().int(),
  createdAt: z.string(),
});

export const clinicsListResponseSchema = z.object({
  data: z.array(clinicItemSchema),
  pagination: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
});

export const clinicIdParamSchema = z.object({
  clinicId: z.string(),
});

export const changeSubscriptionRequestSchema = z.object({
  plan: z.string(),
  status: z.string().optional(),
});

export const changeSubscriptionResponseSchema = z.object({
  id: z.string(),
  plan: z.string(),
  status: z.string(),
});

export const paymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  clinicId: z.string().optional(),
  search: z.string().optional(),
});

export const paymentItemSchema = z.object({
  id: z.string(),
  paymentNumber: z.string(),
  amount: z.number().int(),
  paymentMethod: z.string().nullable(),
  reference: z.string().nullable(),
  receivedAt: z.string(),
  invoiceNumber: z.string(),
  patientName: z.string(),
  clinicName: z.string(),
  clinicId: z.string(),
});

export const paymentsListResponseSchema = z.object({
  data: z.array(paymentItemSchema),
  pagination: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
});

export type SuperAdminStatsResponse = z.infer<typeof superAdminStatsResponseSchema>;
export type UserChartPeriod = z.infer<typeof userChartPeriodEnum>;
export type UserChartQuery = z.infer<typeof userChartQuerySchema>;
export type UserChartDataPoint = z.infer<typeof userChartDataPointSchema>;
export type UserChartResponse = z.infer<typeof userChartResponseSchema>;
export type UsersQuery = z.infer<typeof usersQuerySchema>;
export type UserItem = z.infer<typeof userItemSchema>;
export type UsersListResponse = z.infer<typeof usersListResponseSchema>;
export type ToggleSuperAdminResponse = z.infer<typeof toggleSuperAdminResponseSchema>;
export type ClinicsQuery = z.infer<typeof clinicsQuerySchema>;
export type ClinicItem = z.infer<typeof clinicItemSchema>;
export type ClinicsListResponse = z.infer<typeof clinicsListResponseSchema>;
export type ChangeSubscriptionRequest = z.infer<typeof changeSubscriptionRequestSchema>;
export type ChangeSubscriptionResponse = z.infer<typeof changeSubscriptionResponseSchema>;
export type PaymentsQuery = z.infer<typeof paymentsQuerySchema>;
export type PaymentItem = z.infer<typeof paymentItemSchema>;
export type PaymentsListResponse = z.infer<typeof paymentsListResponseSchema>;
