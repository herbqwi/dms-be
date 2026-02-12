import { z } from '@hono/zod-openapi';

import { sanitizedString, timestampsSchema } from '../../../lib/schema-helpers';

export const getAllergiesQuerySchema = z.object({
  dangerLevel: z.enum(['danger', 'normal']).optional(),
});

export type GetAllergiesQueryParams = z.infer<typeof getAllergiesQuerySchema>;

export const createAllergySchema = z.object({
  name: sanitizedString(1, 100),
  description: sanitizedString(undefined, 500).optional().nullable(),
  dangerLevel: z.enum(['danger', 'normal']),
});

export const updateAllergySchema = z.object({
  name: sanitizedString(1, 100).optional(),
  description: sanitizedString(undefined, 500).optional().nullable(),
  dangerLevel: z.enum(['danger', 'normal']).optional(),
});

export const allergyResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullish(),
  dangerLevel: z.enum(['danger', 'normal']),
  organizationId: z.string(),
  ...timestampsSchema,
});

export const allergyListResponseSchema = z.object({
  data: z.array(allergyResponseSchema),
});

export const patientAllergyResponseSchema = z.object({
  id: z.uuid(),
  allergyId: z.uuid(),
  name: z.string(),
  description: z.string().nullish(),
  dangerLevel: z.enum(['danger', 'normal']),
});

export const patientAllergiesResponseSchema = z.object({
  data: z.array(patientAllergyResponseSchema),
});

export const assignPatientAllergiesSchema = z.object({
  allergyIds: z.array(z.uuid()),
});

export type CreateAllergyInput = z.infer<typeof createAllergySchema>;
export type UpdateAllergyInput = z.infer<typeof updateAllergySchema>;
export type AllergyResponse = z.infer<typeof allergyResponseSchema>;
export type PatientAllergyResponse = z.infer<typeof patientAllergyResponseSchema>;
