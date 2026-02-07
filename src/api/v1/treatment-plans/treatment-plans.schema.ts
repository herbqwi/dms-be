import { z } from '@hono/zod-openapi';

import { TREATMENT_PLAN } from '../../../config/constants';
import {
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';
import { invoiceStatusSchema } from '../invoices/invoices.schema';

const PROCEDURE = {
  NAME_MIN_LENGTH: 2,
  NAME_MAX_LENGTH: 255,
  DESCRIPTION_MAX_LENGTH: 1000,
  TOOTH_NUMBER_MAX_LENGTH: 20,
  NOTES_MAX_LENGTH: 1000,
} as const;

export const treatmentPlanStatusSchema = z.enum([
  'pending',
  'in_progress',
  'completed',
  'cancelled',
]);
export const procedureStatusSchema = z.enum(['pending', 'in_progress', 'completed', 'cancelled']);
export const treatmentPlanReadOnlyReasonSchema = z.enum(['BRANCH_ARCHIVED']);
const procedureToothDataSchema = z.object({
  toothNumber: z.number(),
  status: z.enum(['healthy', 'warning', 'danger']),
  comment: sanitizedString(undefined, PROCEDURE.NOTES_MAX_LENGTH).optional().nullable(),
  treatmentIds: z.array(z.uuid()).optional(),
});

export const createProcedureSchema = z.object({
  name: sanitizedString(PROCEDURE.NAME_MIN_LENGTH, PROCEDURE.NAME_MAX_LENGTH),
  description: sanitizedString(undefined, PROCEDURE.DESCRIPTION_MAX_LENGTH).optional().nullable(),
  toothNumber: sanitizedString(undefined, PROCEDURE.TOOTH_NUMBER_MAX_LENGTH).optional().nullable(),
  teethData: z.record(z.string(), procedureToothDataSchema).optional().nullable(),
  dentistId: z.uuid().optional().nullable(),
  status: procedureStatusSchema.optional(),
  stepOrder: z.number().int().min(1).optional(),
  cost: z.number().int().min(0).optional(),
  notes: sanitizedString(undefined, PROCEDURE.NOTES_MAX_LENGTH).optional().nullable(),
  scheduledAt: z.coerce.date().optional().nullable(),
});

export const updateProcedureSchema = createProcedureSchema.partial();

export const createTreatmentPlanSchema = z.object({
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid().optional().nullable(),
  title: sanitizedString(TREATMENT_PLAN.TITLE_MIN_LENGTH, TREATMENT_PLAN.TITLE_MAX_LENGTH),
  description: sanitizedString(undefined, TREATMENT_PLAN.DESCRIPTION_MAX_LENGTH)
    .optional()
    .nullable(),
  toothNumber: sanitizedString(undefined, TREATMENT_PLAN.TOOTH_NUMBER_MAX_LENGTH)
    .optional()
    .nullable(),
  status: treatmentPlanStatusSchema.optional(),
  estimatedCost: z.number().int().min(0).optional(),
  notes: sanitizedString(undefined, TREATMENT_PLAN.NOTES_MAX_LENGTH).optional().nullable(),
  procedures: z.array(createProcedureSchema).optional(),
});

export const updateTreatmentPlanSchema = z.object({
  dentistId: z.uuid().optional(),
  branchId: z.uuid().optional().nullable(),
  title: sanitizedString(
    TREATMENT_PLAN.TITLE_MIN_LENGTH,
    TREATMENT_PLAN.TITLE_MAX_LENGTH
  ).optional(),
  description: sanitizedString(undefined, TREATMENT_PLAN.DESCRIPTION_MAX_LENGTH)
    .optional()
    .nullable(),
  toothNumber: sanitizedString(undefined, TREATMENT_PLAN.TOOTH_NUMBER_MAX_LENGTH)
    .optional()
    .nullable(),
  status: treatmentPlanStatusSchema.optional(),
  notes: sanitizedString(undefined, TREATMENT_PLAN.NOTES_MAX_LENGTH).optional().nullable(),
});

export const procedureAppointmentSchema = z.object({
  id: z.uuid(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  status: z.enum(['scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show']),
});

export const procedureResponseSchema = z.object({
  id: z.uuid(),
  treatmentPlanId: z.uuid(),
  dentistId: z.uuid().nullish(),
  dentistName: z.string().nullish(),
  name: z.string(),
  description: z.string().nullish(),
  toothNumber: z.string().nullish(),
  teethData: z.record(z.string(), procedureToothDataSchema).nullish(),
  status: procedureStatusSchema,
  stepOrder: z.number().int(),
  cost: z.number().int(),
  paidAmount: z.number().int(),
  notes: z.string().nullish(),
  scheduledAt: z.union([z.string(), z.date()]).nullish(),
  appointment: procedureAppointmentSchema.nullish(),
  ...timestampsSchema,
});

export const treatmentPlanResponseSchema = z.object({
  id: z.uuid(),
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid().nullish(),
  organizationId: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  toothNumber: z.string().nullish(),
  status: treatmentPlanStatusSchema,
  estimatedCost: z.number().int(),
  totalPaid: z.number().int(),
  notes: z.string().nullish(),
  procedures: z.array(procedureResponseSchema).optional(),
  patient: z
    .object({
      id: z.uuid(),
      firstName: z.string(),
      lastName: z.string(),
    })
    .optional(),
  dentist: z
    .object({
      id: z.uuid(),
      user: z.object({
        id: z.string(),
        name: z.string(),
      }),
    })
    .optional(),
  invoice: z
    .object({
      id: z.uuid(),
      invoiceNumber: z.string(),
      status: invoiceStatusSchema,
    })
    .nullish(),
  isReadOnly: z.boolean(),
  readOnlyReasons: z.array(treatmentPlanReadOnlyReasonSchema),
  ...timestampsSchema,
});

export const treatmentPlanListResponseSchema = createPaginatedResponseSchema(
  treatmentPlanResponseSchema
);

export const treatmentPlanIncludeSchema = z.enum(['procedures']);

export const treatmentPlanSortByValues = [
  'createdAt',
  'title',
  'status',
  'estimatedCost',
  'balance',
  'dentistName',
] as const;
export type TreatmentPlanSortBy = (typeof treatmentPlanSortByValues)[number];

export const treatmentPlanQuerySchema = z.object({
  patientId: z.uuid().optional(),
  dentistId: z.uuid().optional(),
  status: treatmentPlanStatusSchema.optional(),
  include: treatmentPlanIncludeSchema.optional(),
  sortBy: createSortBySchema(treatmentPlanSortByValues),
  sortOrder: sortOrderSchema,
});

export const assignProcedureStockSchema = z.object({
  items: z
    .array(
      z.object({
        stockItemId: z.string().uuid(),
        branchId: z.string().uuid(),
        quantity: z.number().int().min(1),
      })
    )
    .min(1),
});

export const procedureStockItemResponseSchema = z.object({
  stockItem: z.object({
    id: z.string().uuid(),
    name: z.string(),
    category: z.string().nullish(),
    imageUrl: z.string().nullish(),
    sku: z.string().nullish(),
    assetValue: z.number().int(),
  }),
  branchId: z.string().uuid(),
  branchName: z.string(),
  quantity: z.number().int(),
});

export const procedureStockItemsResponseSchema = z.object({
  data: z.array(procedureStockItemResponseSchema),
});

export type TreatmentPlanQueryFilters = z.infer<typeof treatmentPlanQuerySchema>;
export type TreatmentPlanStatus = z.infer<typeof treatmentPlanStatusSchema>;
export type ProcedureStatus = z.infer<typeof procedureStatusSchema>;
export type CreateProcedureInput = z.infer<typeof createProcedureSchema>;
export type UpdateProcedureInput = z.infer<typeof updateProcedureSchema>;
export type CreateTreatmentPlanInput = z.infer<typeof createTreatmentPlanSchema>;
export type UpdateTreatmentPlanInput = z.infer<typeof updateTreatmentPlanSchema>;
export type ProcedureResponse = z.infer<typeof procedureResponseSchema>;
export type TreatmentPlanResponse = z.infer<typeof treatmentPlanResponseSchema>;
export type TreatmentPlanReadOnlyReason = z.infer<typeof treatmentPlanReadOnlyReasonSchema>;
export type AssignProcedureStockInput = z.infer<typeof assignProcedureStockSchema>;
export type ProcedureStockItemResponse = z.infer<typeof procedureStockItemResponseSchema>;
