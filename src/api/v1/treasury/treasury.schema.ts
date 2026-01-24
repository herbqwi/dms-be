import { z } from '@hono/zod-openapi';

import { timestampsSchema } from '../../../lib/schema-helpers';

export const treasuryQuerySchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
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
    .nullish(),
});

export const dentistEarningSchema = z.object({
  dentistId: z.uuid(),
  dentistName: z.string(),
  commissionRate: z.number().int(),
  totalEarnings: z.number().int(),
  procedureCount: z.number().int(),
});

export const recentTransactionSchema = z.object({
  paymentId: z.uuid(),
  invoiceId: z.uuid(),
  invoiceNumber: z.string(),
  patientName: z.string(),
  totalAmount: z.number().int(),
  clinicShare: z.number().int(),
  dentistShare: z.number().int(),
  receivedAt: z.union([z.string(), z.date()]),
});

export const treasurySummaryResponseSchema = z.object({
  totalRevenue: z.number().int(),
  clinicRevenue: z.number().int(),
  dentistPayouts: z.number().int(),
  byDentist: z.array(dentistEarningSchema),
  recentTransactions: z.array(recentTransactionSchema),
});

export type TreasuryQueryFilters = z.infer<typeof treasuryQuerySchema>;
export type TreasuryBalanceResponse = z.infer<typeof treasuryBalanceResponseSchema>;
export type DentistEarning = z.infer<typeof dentistEarningSchema>;
export type RecentTransaction = z.infer<typeof recentTransactionSchema>;
export type TreasurySummaryResponse = z.infer<typeof treasurySummaryResponseSchema>;
