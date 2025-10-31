import { z } from 'zod';

import { createPaginatedResponseSchema, timestampsSchema } from '../../../lib/schema-helpers';

const sanitizeString = (str: string) => {
  return str
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim();
};

const sanitizedString = (minLength?: number, maxLength?: number) => {
  let schema = z.string();
  if (minLength) schema = schema.min(minLength, `Must be at least ${minLength} characters`);
  if (maxLength) schema = schema.max(maxLength, `Must be less than ${maxLength} characters`);
  return schema.transform(sanitizeString);
};

export const createClinicSchema = z.object({
  name: sanitizedString(2, 255),
  description: sanitizedString(undefined, 500).optional(),
  phone: z
    .string()
    .max(20, 'Phone must be less than 20 characters')
    .regex(/^[+\d\s()-]+$/, 'Invalid phone format')
    .optional(),
  address: sanitizedString(undefined, 500).optional(),
  logo: z.url().max(2048, 'URL too long').optional(),
});

export const updateClinicSchema = z.object({
  name: sanitizedString(2, 255).optional(),
  description: sanitizedString(undefined, 500).optional(),
  phone: z
    .string()
    .max(20, 'Phone must be less than 20 characters')
    .regex(/^[+\d\s()-]+$/, 'Invalid phone format')
    .optional(),
  address: sanitizedString(undefined, 500).optional(),
  logo: z.url().max(2048, 'URL too long').optional(),
});

export const clinicResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullish(),
  phone: z.string().nullish(),
  address: z.string().nullish(),
  logo: z.string().nullish(),
  ownerId: z.string(),
  ...timestampsSchema,
});

export const clinicListResponseSchema = createPaginatedResponseSchema(clinicResponseSchema);

export type CreateClinicInput = z.infer<typeof createClinicSchema>;
export type UpdateClinicInput = z.infer<typeof updateClinicSchema>;
export type ClinicResponse = z.infer<typeof clinicResponseSchema>;
