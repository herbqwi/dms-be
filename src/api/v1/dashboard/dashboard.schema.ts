import { z } from '@hono/zod-openapi';

export const kpiStatsResponseSchema = z.object({
  newPatients: z.object({
    count: z.number().int(),
    change: z.number().int(),
    changePercent: z.number(),
  }),
  outstandingInvoices: z.object({
    total: z.number().int(),
    count: z.number().int(),
  }),
  activeTreatmentPlans: z.object({
    count: z.number().int(),
  }),
});

export const popularTreatmentItemSchema = z.object({
  title: z.string(),
  count: z.number().int(),
});

export const popularTreatmentsResponseSchema = z.object({
  data: z.array(popularTreatmentItemSchema),
});

export const visitorStatsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(90),
});

export const dailyVisitorStatSchema = z.object({
  date: z.string(),
  visitors: z.number().int(),
  returning: z.number().int(),
});

export const visitorStatsResponseSchema = z.object({
  data: z.array(dailyVisitorStatSchema),
});

export const cashFlowPeriodEnum = z.enum(['weekly', 'monthly']);

export const cashFlowQuerySchema = z.object({
  period: cashFlowPeriodEnum.default('weekly'),
});

export const cashFlowDataPointSchema = z.object({
  periodStart: z.string(),
  periodEnd: z.string(),
  label: z.string(),
  amount: z.number().int(),
});

export const cashFlowResponseSchema = z.object({
  data: z.array(cashFlowDataPointSchema),
  total: z.number().int(),
});

export type KpiStatsResponse = z.infer<typeof kpiStatsResponseSchema>;
export type PopularTreatmentItem = z.infer<typeof popularTreatmentItemSchema>;
export type PopularTreatmentsResponse = z.infer<typeof popularTreatmentsResponseSchema>;
export type VisitorStatsQuery = z.infer<typeof visitorStatsQuerySchema>;
export type DailyVisitorStat = z.infer<typeof dailyVisitorStatSchema>;
export type VisitorStatsResponse = z.infer<typeof visitorStatsResponseSchema>;
export type CashFlowPeriod = z.infer<typeof cashFlowPeriodEnum>;
export type CashFlowQuery = z.infer<typeof cashFlowQuerySchema>;
export type CashFlowDataPoint = z.infer<typeof cashFlowDataPointSchema>;
export type CashFlowResponse = z.infer<typeof cashFlowResponseSchema>;

// Sales Stats
export const salesStatItemSchema = z.object({
  current: z.number().int().describe('Current period value in agorot/cents'),
  previous: z.number().int().describe('Previous period value in agorot/cents'),
  change: z.number().int().describe('Absolute change (current - previous) in agorot/cents'),
  changePercent: z.number().describe('Percentage change from previous period'),
});

export const salesStatsResponseSchema = z.object({
  revenue: salesStatItemSchema.describe('Total revenue from paid invoices'),
  profit: salesStatItemSchema.describe('Total payments received (paidAmount)'),
  transactions: salesStatItemSchema.describe('Number of paid invoices'),
  averageOrderValue: salesStatItemSchema.describe('Average invoice value'),
  period: z.object({
    current: z.object({
      start: z.string(),
      end: z.string(),
    }),
    previous: z.object({
      start: z.string(),
      end: z.string(),
    }),
  }),
});

export type SalesStatItem = z.infer<typeof salesStatItemSchema>;
export type SalesStatsResponse = z.infer<typeof salesStatsResponseSchema>;
