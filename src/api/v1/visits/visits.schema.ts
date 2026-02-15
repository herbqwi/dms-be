import { z } from '@hono/zod-openapi';

import { TREATMENT } from '../../../config/constants';
import {
  createPaginatedResponseSchema,
  createSortBySchema,
  moneyResponseSchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

export const VISIT = {
  TITLE_MAX_LENGTH: 255,
  NOTES_MAX_LENGTH: 2000,
  TOOTH_NUMBER_MIN: 11,
  TOOTH_NUMBER_MAX: 48,
  STOCK_ITEM_QUANTITY_MIN: 1,
  STOCK_ITEM_QUANTITY_MAX: 1000,
} as const;

const visitStatuses = [
  'draft',
  'scheduled',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
  'late',
] as const;

const toothNumberSchema = z.number().int().min(VISIT.TOOTH_NUMBER_MIN).max(VISIT.TOOTH_NUMBER_MAX);
const priceOverrideInputSchema = z
  .coerce.number()
  .min(TREATMENT.PRICE_MIN)
  .max(TREATMENT.PRICE_MAX);
const treatmentPriceOverridesSchema = z.record(z.uuid(), priceOverrideInputSchema);

export const createVisitSchema = z.object({
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid(),
  title: sanitizedString(undefined, VISIT.TITLE_MAX_LENGTH).optional().nullable(),
  notes: sanitizedString(undefined, VISIT.NOTES_MAX_LENGTH).optional().nullable(),
  treatmentPriceOverrides: treatmentPriceOverridesSchema.optional(),
  scheduledAt: z.coerce.date().optional().nullable(),
  endTime: z.coerce.date().optional().nullable(),
});

export const updateVisitSchema = z.object({
  title: sanitizedString(undefined, VISIT.TITLE_MAX_LENGTH).optional().nullable(),
  notes: sanitizedString(undefined, VISIT.NOTES_MAX_LENGTH).optional().nullable(),
  treatmentPriceOverrides: treatmentPriceOverridesSchema.optional(),
  status: z.enum(visitStatuses).optional(),
  scheduledAt: z.coerce.date().optional().nullable(),
  endTime: z.coerce.date().optional().nullable(),
  dentistId: z.uuid().optional(),
});

export const addToothTreatmentSchema = z.object({
  toothNumber: toothNumberSchema,
  treatmentId: z.uuid(),
  priceOverride: priceOverrideInputSchema.optional().nullable(),
});

export const updateToothTreatmentSchema = z.object({
  priceOverride: priceOverrideInputSchema.optional().nullable(),
});

export const toothTreatmentResponseSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid(),
  toothNumber: z.number().int(),
  treatmentId: z.uuid(),
  treatmentName: z.string(),
  treatmentColor: z.string(),
  treatmentCode: z.string().nullish(),
  catalogPrice: moneyResponseSchema,
  priceOverride: moneyResponseSchema.nullish(),
  effectivePrice: moneyResponseSchema,
  ...timestampsSchema,
});

export const visitStockItemResponseSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid(),
  stockItemId: z.uuid(),
  stockItemName: z.string(),
  stockItemImageUrl: z.string().nullish(),
  quantity: z.number().int(),
  unitPrice: z.number().min(0),
  totalPrice: z.number().min(0),
  ...timestampsSchema,
});

export const addVisitStockItemSchema = z.object({
  stockItemId: z.uuid(),
  quantity: z.number().int().min(VISIT.STOCK_ITEM_QUANTITY_MIN).max(VISIT.STOCK_ITEM_QUANTITY_MAX),
});

export const updateVisitStockItemSchema = z.object({
  quantity: z.number().int().min(VISIT.STOCK_ITEM_QUANTITY_MIN).max(VISIT.STOCK_ITEM_QUANTITY_MAX),
});

export const visitResponseSchema = z.object({
  id: z.uuid(),
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid(),
  organizationId: z.string(),
  title: z.string().nullish(),
  notes: z.string().nullish(),
  treatmentPriceOverrides: treatmentPriceOverridesSchema.default({}),
  status: z.enum(visitStatuses),
  scheduledAt: z.union([z.date(), z.string()]).nullish(),
  endTime: z.union([z.date(), z.string()]).nullish(),
  completedAt: z.union([z.date(), z.string()]).nullish(),
  totalPrice: moneyResponseSchema,
  dentistName: z.string().nullish(),
  toothTreatments: z.array(toothTreatmentResponseSchema),
  stockItems: z.array(visitStockItemResponseSchema),
  invoiceId: z.uuid().nullish(),
  invoiceStatus: z.enum(['draft', 'pending', 'partial', 'paid', 'overdue', 'cancelled']).nullish(),
  ...timestampsSchema,
});

export const visitPaginatedListResponseSchema = createPaginatedResponseSchema(visitResponseSchema);

export const visitListResponseSchema = z.object({
  data: z.array(visitResponseSchema),
});

export const visitSortByValues = ['createdAt', 'scheduledAt', 'status'] as const;
export type VisitSortBy = (typeof visitSortByValues)[number];

export const visitQuerySchema = z
  .object({
    patientId: z.uuid().optional(),
    dentistId: z.uuid().optional(),
    status: z.enum(['draft', 'scheduled', 'in_progress', 'completed', 'cancelled']).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
      .optional(),
    start: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
      .optional(),
    end: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/))
      .optional(),
    excludeFinished: z.enum(['true', 'false']).optional(),
    upcomingOnly: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
    sortBy: createSortBySchema(visitSortByValues),
    sortOrder: sortOrderSchema,
  })
  .refine((data) => !(data.date && (data.start || data.end)), {
    message: 'Cannot combine date with start/end range',
    path: ['date'],
  });

export const toothHistoryItemSchema = z.object({
  id: z.uuid(),
  toothNumber: z.number().int(),
  treatmentId: z.uuid(),
  treatmentName: z.string(),
  treatmentColor: z.string(),
  treatmentCode: z.string().nullish(),
  effectivePrice: moneyResponseSchema,
  visitId: z.uuid(),
  visitTitle: z.string().nullish(),
  visitStatus: z.string(),
  visitDate: z.union([z.date(), z.string()]).nullish(),
  dentistName: z.string().nullish(),
});

export const toothHistoryResponseSchema = z.object({
  data: z.array(toothHistoryItemSchema),
});

export const visitByDateRangeQuerySchema = z.object({
  start: z.string().openapi({ example: '2026-01-01T00:00:00.000Z' }),
  end: z.string().openapi({ example: '2026-01-31T23:59:59.999Z' }),
  dentistId: z.uuid().optional(),
});

export const visitByDateQuerySchema = z.object({
  date: z.string().openapi({ example: '2026-01-15' }),
  dentistId: z.uuid().optional(),
  excludeFinished: z.coerce.boolean().optional(),
  upcomingOnly: z.coerce.boolean().optional(),
});

export const syncVisitInvoicesSchema = z.object({
  patientId: z.uuid(),
});

export const syncVisitInvoicesResponseSchema = z.object({
  data: z.array(visitResponseSchema),
});

const visitIdRefSchema = z
  .union([
    z.uuid(),
    z.string().regex(/^__temp_\d+__$/, 'Must be UUID or __temp_N__ for new visit in batch'),
    z.number().int().nonnegative(),
  ])
  .transform((val) => (typeof val === 'number' ? `__temp_${val}__` : val));

export const batchSyncOperationsSchema = z.object({
  createVisits: z.array(createVisitSchema).optional().default([]),
  updateVisits: z
    .array(
      z.object({
        visitId: z.uuid(),
        body: updateVisitSchema,
      })
    )
    .optional()
    .default([]),
  deleteVisitIds: z.array(z.uuid()).optional().default([]),
  addTreatments: z
    .array(
      z.object({
        visitId: visitIdRefSchema,
        body: addToothTreatmentSchema,
      })
    )
    .optional()
    .default([]),
  removeTreatmentIds: z.array(z.uuid()).optional().default([]),
  updateTreatments: z
    .array(
      z.object({
        toothTreatmentId: z.uuid(),
        priceOverride: priceOverrideInputSchema.nullable(),
      })
    )
    .optional()
    .default([]),
  addStockItems: z
    .array(
      z.object({
        visitId: visitIdRefSchema,
        stockItemId: z.uuid(),
        quantity: z.number().int().min(VISIT.STOCK_ITEM_QUANTITY_MIN).max(VISIT.STOCK_ITEM_QUANTITY_MAX),
      })
    )
    .optional()
    .default([]),
  removeStockItemIds: z.array(z.uuid()).optional().default([]),
  updateStockItems: z
    .array(
      z.object({
        id: z.uuid(),
        quantity: z.number().int().min(VISIT.STOCK_ITEM_QUANTITY_MIN).max(VISIT.STOCK_ITEM_QUANTITY_MAX),
      })
    )
    .optional()
    .default([]),
});

export const batchSyncSchema = z.object({
  patientId: z.uuid(),
  operations: batchSyncOperationsSchema,
  syncInvoices: z.boolean().optional().default(true),
});

export const batchSyncResponseSchema = z.object({
  data: z.array(visitResponseSchema),
  createdVisitIds: z.array(z.uuid()),
});

export type CreateVisitInput = z.infer<typeof createVisitSchema>;
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>;
export type AddToothTreatmentInput = z.infer<typeof addToothTreatmentSchema>;
export type UpdateToothTreatmentInput = z.infer<typeof updateToothTreatmentSchema>;
export type AddVisitStockItemInput = z.infer<typeof addVisitStockItemSchema>;
export type UpdateVisitStockItemInput = z.infer<typeof updateVisitStockItemSchema>;
export type VisitByDateRangeQuery = z.infer<typeof visitByDateRangeQuerySchema>;
export type VisitByDateQuery = z.infer<typeof visitByDateQuerySchema>;
export type SyncVisitInvoicesInput = z.infer<typeof syncVisitInvoicesSchema>;
export type BatchSyncInput = z.infer<typeof batchSyncSchema>;
export type BatchSyncOperations = z.infer<typeof batchSyncOperationsSchema>;
export type VisitResponse = z.infer<typeof visitResponseSchema>;
export type ToothTreatmentResponse = z.infer<typeof toothTreatmentResponseSchema>;
export type VisitStockItemResponse = z.infer<typeof visitStockItemResponseSchema>;
export type ToothHistoryItem = z.infer<typeof toothHistoryItemSchema>;
export type VisitQueryFilters = z.infer<typeof visitQuerySchema>;
