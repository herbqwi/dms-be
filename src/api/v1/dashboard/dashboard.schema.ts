import { z } from '@hono/zod-openapi';

export const kpiStatsResponseSchema = z.object({
  revenue: z.object({
    total: z.number().int(),
    paymentsCount: z.number().int(),
  }),
  outstandingInvoices: z.object({
    total: z.number().int(),
    count: z.number().int(),
  }),
  activeVisits: z.object({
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
  expense: z.number().int(),
});

export const cashFlowResponseSchema = z.object({
  data: z.array(cashFlowDataPointSchema),
  total: z.number().int(),
  totalExpense: z.number().int(),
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

export const salesStatsResponseSchema = z.object({
  totalSales: z.number().int().describe('Total amount received this month in agorot/cents'),
  totalPayments: z.number().int().describe('Number of payments received this month'),
  totalUnpaid: z.number().int().describe('Total unpaid balance in agorot/cents'),
  period: z.object({
    start: z.string(),
    end: z.string(),
  }),
});

export type SalesStatsResponse = z.infer<typeof salesStatsResponseSchema>;

export const dashboardInitResponseSchema = z.object({
  stats: kpiStatsResponseSchema,
  cashFlow: cashFlowResponseSchema,
  popularTreatments: popularTreatmentsResponseSchema,
});

export type DashboardInitResponse = z.infer<typeof dashboardInitResponseSchema>;

export const stockOverviewCountsSchema = z.object({
  total: z.number().int(),
  available: z.number().int(),
  lowStock: z.number().int(),
  outOfStock: z.number().int(),
});

export const stockOverviewCriticalItemSchema = z.object({
  stockItemId: z.string(),
  stockItemName: z.string(),
  branchId: z.string(),
  branchName: z.string(),
  quantity: z.number().int(),
  assetValue: z.number().int(),
  status: z.enum(['low_stock', 'out_of_stock']),
});

export const stockOverviewBranchSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  address: z.string().nullable(),
});

export const stockOverviewResponseSchema = z.object({
  counts: stockOverviewCountsSchema,
  criticalItems: z.array(stockOverviewCriticalItemSchema),
  branches: z.array(stockOverviewBranchSchema),
});

export type StockOverviewResponse = z.infer<typeof stockOverviewResponseSchema>;
