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

export const createBranchSchema = z.object({
  name: sanitizedString(2, 255),
  code: sanitizedString(2, 50),
  phone: z
    .string()
    .max(20, 'Phone must be less than 20 characters')
    .regex(/^[+\d\s()-]+$/, 'Invalid phone format')
    .optional(),
  email: z.email('Invalid email format').max(255).optional(),
  address: sanitizedString(undefined, 500).optional(),
  city: sanitizedString(undefined, 100).optional(),
  state: sanitizedString(undefined, 100).optional(),
  postalCode: sanitizedString(undefined, 20).optional(),
  country: sanitizedString(undefined, 100).optional(),
  isMain: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const updateBranchSchema = z.object({
  name: sanitizedString(2, 255).optional(),
  code: sanitizedString(2, 50).optional(),
  phone: z
    .string()
    .max(20, 'Phone must be less than 20 characters')
    .regex(/^[+\d\s()-]+$/, 'Invalid phone format')
    .optional(),
  email: z.email('Invalid email format').max(255).optional(),
  address: sanitizedString(undefined, 500).optional(),
  city: sanitizedString(undefined, 100).optional(),
  state: sanitizedString(undefined, 100).optional(),
  postalCode: sanitizedString(undefined, 20).optional(),
  country: sanitizedString(undefined, 100).optional(),
  isMain: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const branchResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
  phone: z.string().nullish(),
  email: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  postalCode: z.string().nullish(),
  country: z.string().nullish(),
  isMain: z.boolean(),
  isActive: z.boolean(),
  clinicId: z.uuid(),
  ...timestampsSchema,
});

export const branchListResponseSchema = createPaginatedResponseSchema(branchResponseSchema);

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type BranchResponse = z.infer<typeof branchResponseSchema>;
