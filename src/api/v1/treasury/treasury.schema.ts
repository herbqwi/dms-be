import { z } from '@hono/zod-openapi';

import {
  createSortBySchema,
  createSortOrderSchema,
  moneyResponseSchema,
} from '../../../lib/schema-helpers';

export const dentistSortByValues = [
  'dentistName',
  'commissionRate',
  'visitCount',
  'totalEarnings',
] as const;
export type DentistSortBy = (typeof dentistSortByValues)[number];

export const transactionSortByValues = [
  'createdAt',
  'receivedAt',
  'invoiceNumber',
  'totalAmount',
  'clinicShare',
  'dentistShare',
] as const;
export type TransactionSortBy = (typeof transactionSortByValues)[number];

export const treasuryQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  dentistSortBy: createSortBySchema(dentistSortByValues, 'dentistSortBy'),
  dentistSortOrder: createSortOrderSchema('dentistSortOrder'),
  transactionSortBy: createSortBySchema(transactionSortByValues, 'transactionSortBy'),
  transactionSortOrder: createSortOrderSchema('transactionSortOrder'),
});

export const dentistEarningSchema = z.object({
  dentistId: z.uuid(),
  dentistName: z.string(),
  commissionRate: z.number().int(),
  totalEarnings: moneyResponseSchema,
  visitCount: z.number().int(),
});

export const recentTransactionSchema = z.object({
  paymentId: z.uuid(),
  invoiceId: z.uuid(),
  invoiceNumber: z.string(),
  patientName: z.string(),
  totalAmount: moneyResponseSchema,
  clinicShare: moneyResponseSchema,
  dentistShare: moneyResponseSchema,
  receivedAt: z.string(),
});

export const treasuryBalanceResponseSchema = z.object({
  totalRevenue: moneyResponseSchema,
  clinicRevenue: moneyResponseSchema,
  dentistPayouts: moneyResponseSchema,
  totalExpenses: moneyResponseSchema,
  netClinicRevenue: moneyResponseSchema,
  period: z
    .object({
      start: z.string(),
      end: z.string(),
    })
    .nullable(),
});

export const treasurySummaryResponseSchema = z.object({
  totalRevenue: moneyResponseSchema,
  clinicRevenue: moneyResponseSchema,
  dentistPayouts: moneyResponseSchema,
  totalExpenses: moneyResponseSchema,
  netClinicRevenue: moneyResponseSchema,
  byDentist: z.array(dentistEarningSchema),
  recentTransactions: z.array(recentTransactionSchema),
});

export type TreasuryQuery = z.infer<typeof treasuryQuerySchema>;
export type DentistEarning = z.infer<typeof dentistEarningSchema>;
export type RecentTransaction = z.infer<typeof recentTransactionSchema>;
export type TreasuryBalanceResponse = z.infer<typeof treasuryBalanceResponseSchema>;
export type TreasurySummaryResponse = z.infer<typeof treasurySummaryResponseSchema>;
