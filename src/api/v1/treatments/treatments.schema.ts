import { z } from '@hono/zod-openapi';

import { TREATMENT } from '../../../config/constants';
import {
  booleanQueryParam,
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const treatmentColorSchema = z
  .string()
  .regex(TREATMENT.COLOR_REGEX, 'Color must be a valid hex color (#RRGGBB)')
  .transform((value) => value.toUpperCase());

const treatmentCodeSchema = sanitizedString(undefined, TREATMENT.CODE_MAX_LENGTH)
  .optional()
  .nullable();
const treatmentPriceSchema = z
  .number()
  .int()
  .min(TREATMENT.PRICE_MIN)
  .max(TREATMENT.PRICE_MAX);

export const createTreatmentSchema = z.object({
  name: sanitizedString(TREATMENT.NAME_MIN_LENGTH, TREATMENT.NAME_MAX_LENGTH),
  code: treatmentCodeSchema,
  description: sanitizedString(undefined, TREATMENT.DESCRIPTION_MAX_LENGTH)
    .optional()
    .nullable(),
  color: treatmentColorSchema,
  price: treatmentPriceSchema,
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const updateTreatmentSchema = z.object({
  name: sanitizedString(TREATMENT.NAME_MIN_LENGTH, TREATMENT.NAME_MAX_LENGTH).optional(),
  code: treatmentCodeSchema,
  description: sanitizedString(undefined, TREATMENT.DESCRIPTION_MAX_LENGTH)
    .optional()
    .nullable(),
  color: treatmentColorSchema.optional(),
  price: treatmentPriceSchema.optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const treatmentSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string().nullish(),
  color: z.string(),
  price: z.number().int(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
});

export const treatmentsSummaryResponseSchema = z.object({
  data: z.array(treatmentSummarySchema),
});

export const treatmentResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.string(),
  name: z.string(),
  code: z.string().nullish(),
  description: z.string().nullish(),
  color: z.string(),
  price: z.number().int(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  ...timestampsSchema,
});

export const treatmentListResponseSchema = createPaginatedResponseSchema(treatmentResponseSchema);

export const treatmentSortByValues = [
  'createdAt',
  'updatedAt',
  'name',
  'code',
  'price',
  'sortOrder',
  'isActive',
] as const;
export type TreatmentSortBy = (typeof treatmentSortByValues)[number];

export const treatmentQuerySchema = z.object({
  search: z.string().optional(),
  isActive: booleanQueryParam().optional(),
  sortBy: createSortBySchema(treatmentSortByValues),
  sortOrder: sortOrderSchema,
});

export const treatmentSummaryQuerySchema = z.object({
  isActive: booleanQueryParam().optional(),
});

export type CreateTreatmentInput = z.infer<typeof createTreatmentSchema>;
export type UpdateTreatmentInput = z.infer<typeof updateTreatmentSchema>;
export type TreatmentResponse = z.infer<typeof treatmentResponseSchema>;
export type TreatmentSummary = z.infer<typeof treatmentSummarySchema>;
export type TreatmentQueryFilters = z.infer<typeof treatmentQuerySchema>;
export type TreatmentSummaryQuery = z.infer<typeof treatmentSummaryQuerySchema>;
