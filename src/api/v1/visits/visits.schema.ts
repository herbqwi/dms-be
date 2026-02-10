import { z } from '@hono/zod-openapi';

import { TREATMENT } from '../../../config/constants';
import { sanitizedString, timestampsSchema } from '../../../lib/schema-helpers';

export const VISIT = {
  TITLE_MAX_LENGTH: 255,
  NOTES_MAX_LENGTH: 2000,
  TOOTH_NUMBER_MIN: 11,
  TOOTH_NUMBER_MAX: 48,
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

export const createVisitSchema = z.object({
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid(),
  title: sanitizedString(undefined, VISIT.TITLE_MAX_LENGTH).optional().nullable(),
  notes: sanitizedString(undefined, VISIT.NOTES_MAX_LENGTH).optional().nullable(),
  scheduledAt: z.coerce.date().optional().nullable(),
  endTime: z.coerce.date().optional().nullable(),
});

export const updateVisitSchema = z.object({
  title: sanitizedString(undefined, VISIT.TITLE_MAX_LENGTH).optional().nullable(),
  notes: sanitizedString(undefined, VISIT.NOTES_MAX_LENGTH).optional().nullable(),
  status: z.enum(visitStatuses).optional(),
  scheduledAt: z.coerce.date().optional().nullable(),
  endTime: z.coerce.date().optional().nullable(),
  dentistId: z.uuid().optional(),
});

export const addToothTreatmentSchema = z.object({
  toothNumber: toothNumberSchema,
  treatmentId: z.uuid(),
  priceOverride: z
    .number()
    .int()
    .min(TREATMENT.PRICE_MIN)
    .max(TREATMENT.PRICE_MAX)
    .optional()
    .nullable(),
});

export const updateToothTreatmentSchema = z.object({
  priceOverride: z
    .number()
    .int()
    .min(TREATMENT.PRICE_MIN)
    .max(TREATMENT.PRICE_MAX)
    .optional()
    .nullable(),
});

export const toothTreatmentResponseSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid(),
  toothNumber: z.number().int(),
  treatmentId: z.uuid(),
  treatmentName: z.string(),
  treatmentColor: z.string(),
  treatmentCode: z.string().nullish(),
  catalogPrice: z.number().int(),
  priceOverride: z.number().int().nullish(),
  effectivePrice: z.number().int(),
  ...timestampsSchema,
});

export const visitResponseSchema = z.object({
  id: z.uuid(),
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid(),
  organizationId: z.string(),
  title: z.string().nullish(),
  notes: z.string().nullish(),
  status: z.enum(visitStatuses),
  scheduledAt: z.union([z.date(), z.string()]).nullish(),
  endTime: z.union([z.date(), z.string()]).nullish(),
  completedAt: z.union([z.date(), z.string()]).nullish(),
  totalPrice: z.number().int(),
  dentistName: z.string().nullish(),
  toothTreatments: z.array(toothTreatmentResponseSchema),
  ...timestampsSchema,
});

export const visitListResponseSchema = z.object({
  data: z.array(visitResponseSchema),
});

export const visitQuerySchema = z.object({
  patientId: z.uuid(),
  status: z.enum(visitStatuses).optional(),
});

export const toothHistoryItemSchema = z.object({
  id: z.uuid(),
  toothNumber: z.number().int(),
  treatmentId: z.uuid(),
  treatmentName: z.string(),
  treatmentColor: z.string(),
  treatmentCode: z.string().nullish(),
  effectivePrice: z.number().int(),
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

export type CreateVisitInput = z.infer<typeof createVisitSchema>;
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>;
export type AddToothTreatmentInput = z.infer<typeof addToothTreatmentSchema>;
export type UpdateToothTreatmentInput = z.infer<typeof updateToothTreatmentSchema>;
export type VisitByDateRangeQuery = z.infer<typeof visitByDateRangeQuerySchema>;
export type VisitByDateQuery = z.infer<typeof visitByDateQuerySchema>;
export type SyncVisitInvoicesInput = z.infer<typeof syncVisitInvoicesSchema>;
export type VisitResponse = z.infer<typeof visitResponseSchema>;
export type ToothTreatmentResponse = z.infer<typeof toothTreatmentResponseSchema>;
export type ToothHistoryItem = z.infer<typeof toothHistoryItemSchema>;
