import { z } from '@hono/zod-openapi';

import { BRANCH, VALIDATION } from '../../../config/constants';
import {
  booleanQueryParam,
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const phoneSchema = z
  .string()
  .max(BRANCH.PHONE_MAX_LENGTH, `Phone must be less than ${BRANCH.PHONE_MAX_LENGTH} characters`)
  .regex(/^[+\d\s()-]+$/, 'Invalid phone format')
  .optional();

export const createBranchSchema = z.object({
  name: sanitizedString(BRANCH.NAME_MIN_LENGTH, BRANCH.NAME_MAX_LENGTH),
  code: sanitizedString(BRANCH.CODE_MIN_LENGTH, BRANCH.CODE_MAX_LENGTH),
  phone: phoneSchema,
  email: z.email('Invalid email format').max(VALIDATION.USER.EMAIL_MAX_LENGTH).optional(),
  address: sanitizedString(undefined, BRANCH.ADDRESS_MAX_LENGTH).optional(),
  city: sanitizedString(undefined, BRANCH.CITY_MAX_LENGTH).optional(),
  state: sanitizedString(undefined, BRANCH.STATE_MAX_LENGTH).optional(),
  postalCode: sanitizedString(undefined, BRANCH.POSTAL_CODE_MAX_LENGTH).optional(),
  country: sanitizedString(undefined, BRANCH.COUNTRY_MAX_LENGTH).optional(),
  isMain: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const updateBranchSchema = z.object({
  name: sanitizedString(BRANCH.NAME_MIN_LENGTH, BRANCH.NAME_MAX_LENGTH).optional(),
  code: sanitizedString(BRANCH.CODE_MIN_LENGTH, BRANCH.CODE_MAX_LENGTH).optional(),
  phone: phoneSchema,
  email: z.email('Invalid email format').max(VALIDATION.USER.EMAIL_MAX_LENGTH).optional(),
  address: sanitizedString(undefined, BRANCH.ADDRESS_MAX_LENGTH).optional(),
  city: sanitizedString(undefined, BRANCH.CITY_MAX_LENGTH).optional(),
  state: sanitizedString(undefined, BRANCH.STATE_MAX_LENGTH).optional(),
  postalCode: sanitizedString(undefined, BRANCH.POSTAL_CODE_MAX_LENGTH).optional(),
  country: sanitizedString(undefined, BRANCH.COUNTRY_MAX_LENGTH).optional(),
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
  organizationId: z.string(),
  ...timestampsSchema,
});

export const branchListResponseSchema = createPaginatedResponseSchema(branchResponseSchema);

export const branchSortByValues = ['createdAt', 'name', 'phone', 'address', 'isActive'] as const;
export type BranchSortBy = (typeof branchSortByValues)[number];

export const branchQuerySchema = z.object({
  search: z.string().optional(),
  isActive: booleanQueryParam().optional(),
  isMain: booleanQueryParam().optional(),
  sortBy: createSortBySchema(branchSortByValues),
  sortOrder: sortOrderSchema,
});

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type BranchResponse = z.infer<typeof branchResponseSchema>;
export type BranchQueryFilters = z.infer<typeof branchQuerySchema>;
