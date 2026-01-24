import { z } from '@hono/zod-openapi';

export const treasuryQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const dentistEarningSchema = z.object({
  dentistId: z.string().uuid(),
  dentistName: z.string(),
  commissionRate: z.number().int(),
  totalEarnings: z.number().int(),
  procedureCount: z.number().int(),
});

export const recentTransactionSchema = z.object({
  paymentId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  invoiceNumber: z.string(),
  patientName: z.string(),
  totalAmount: z.number().int(),
  clinicShare: z.number().int(),
  dentistShare: z.number().int(),
  receivedAt: z.union([z.string(), z.date()]),
});

export const treasuryBalanceResponseSchema = z.object({
  totalRevenue: z.number().int(),
  clinicRevenue: z.number().int(),
  dentistPayouts: z.number().int(),
  period: z
    .object({
      start: z.string(),
      end: z.string(),
    })
    .nullable(),
});

export const treasurySummaryResponseSchema = z.object({
  totalRevenue: z.number().int(),
  clinicRevenue: z.number().int(),
  dentistPayouts: z.number().int(),
  byDentist: z.array(dentistEarningSchema),
  recentTransactions: z.array(recentTransactionSchema),
});

export type TreasuryQuery = z.infer<typeof treasuryQuerySchema>;
export type DentistEarning = z.infer<typeof dentistEarningSchema>;
export type RecentTransaction = z.infer<typeof recentTransactionSchema>;
export type TreasuryBalanceResponse = z.infer<typeof treasuryBalanceResponseSchema>;
export type TreasurySummaryResponse = z.infer<typeof treasurySummaryResponseSchema>;
