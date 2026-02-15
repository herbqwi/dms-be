import { z } from '@hono/zod-openapi';

import { CURRENCY } from '../../../config/constants';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createSortBySchema, sortOrderSchema } from '../../../lib/schema-helpers';

export const organizationWithOwnerSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().nullable(),
  currency: z.enum(CURRENCY.SUPPORTED),
  ownerName: z.string().nullable(),
  createdAt: z.string(),
  hasAccess: z
    .boolean()
    .openapi({ description: 'Whether the organization has active subscription access' }),
  isTrialExpired: z
    .boolean()
    .openapi({ description: 'Whether the organization trial has expired' }),
});

export const organizationListResponseSchema = z.array(organizationWithOwnerSchema);

export type OrganizationWithOwner = z.infer<typeof organizationWithOwnerSchema>;

export const staffMemberUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
});

export const staffMemberSchema = z.object({
  id: z.string(),
  userId: z.string(),
  role: z.string(),
  createdAt: z.string(),
  user: staffMemberUserSchema,
});

export const staffInvitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.string(),
  status: z.string(),
  expiresAt: z.string(),
  organizationId: z.string(),
  inviterId: z.string(),
});

export const staffResponseSchema = z.object({
  members: z.array(staffMemberSchema),
  invitations: z.array(staffInvitationSchema),
});

export type StaffMember = z.infer<typeof staffMemberSchema>;
export type StaffInvitation = z.infer<typeof staffInvitationSchema>;
export type StaffResponse = z.infer<typeof staffResponseSchema>;

export const deleteMemberParamsSchema = z.object({
  organizationId: z.string().min(1),
  memberId: z.string().min(1),
});

export const deleteMemberResponseSchema = z.object({
  success: z.boolean(),
  removedUserId: z.string(),
});

export type DeleteMemberParams = z.infer<typeof deleteMemberParamsSchema>;
export type DeleteMemberResponse = z.infer<typeof deleteMemberResponseSchema>;

export const staffSortByValues = ['createdAt', 'name', 'email', 'role'] as const;
export type StaffSortBy = (typeof staffSortByValues)[number];

export const staffQuerySchema = paginationQuerySchema.extend({
  search: z.string().optional(),
  role: z.string().optional(),
  sortBy: createSortBySchema(staffSortByValues),
  sortOrder: sortOrderSchema,
});

export type StaffQuery = z.infer<typeof staffQuerySchema>;

export const staffPaginatedResponseSchema = z.object({
  members: z.array(staffMemberSchema),
  invitations: z.array(staffInvitationSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    totalPages: z.number(),
    hasNextPage: z.boolean(),
    hasPrevPage: z.boolean(),
  }),
});

export type StaffPaginatedResponse = z.infer<typeof staffPaginatedResponseSchema>;

export const eligibleOwnerSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role: z.string(),
});

export const eligibleOwnersResponseSchema = z.object({
  owners: z.array(eligibleOwnerSchema),
});

export type EligibleOwner = z.infer<typeof eligibleOwnerSchema>;
export type EligibleOwnersResponse = z.infer<typeof eligibleOwnersResponseSchema>;

export const requestTransferOtpBodySchema = z.object({
  newOwnerId: z.string().min(1),
  password: z.string().min(1),
});

export const requestTransferOtpResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

export type RequestTransferOtpBody = z.infer<typeof requestTransferOtpBodySchema>;
export type RequestTransferOtpResponse = z.infer<typeof requestTransferOtpResponseSchema>;

export const confirmTransferBodySchema = z.object({
  otp: z.string().length(6),
});

export const confirmTransferResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});

export type ConfirmTransferBody = z.infer<typeof confirmTransferBodySchema>;
export type ConfirmTransferResponse = z.infer<typeof confirmTransferResponseSchema>;

export const inviteByCodeBodySchema = z.object({
  invitationCode: z.string().min(1).max(10),
  role: z.string().min(1),
  organizationId: z.string().min(1),
  teamId: z.string().optional(),
});

export const inviteByCodeResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  organizationId: z.string(),
  role: z.string(),
  status: z.string(),
  expiresAt: z.string(),
});

export type InviteByCodeBody = z.infer<typeof inviteByCodeBodySchema>;
export type InviteByCodeResponse = z.infer<typeof inviteByCodeResponseSchema>;

export const createCurrencyConversionBodySchema = z.object({
  targetCurrency: z.enum(CURRENCY.SUPPORTED).openapi({
    description: 'Target currency to convert to',
    example: 'USD',
  }),
  rate: z
    .string()
    .regex(/^-?\d+(\.\d+)?$/, 'Must be a valid decimal number string')
    .openapi({
      description: 'Conversion rate as target_per_source multiplier',
      example: '3.08',
    }),
  idempotencyKey: z.string().optional().openapi({
    description: 'Optional idempotency key to prevent duplicate conversions',
  }),
  note: z.string().max(500).optional().openapi({
    description: 'Optional note for the conversion',
  }),
});

export const currencyConversionBatchResponseSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string(),
  fromCurrency: z.string(),
  toCurrency: z.string(),
  rate: z.string(),
  status: z.enum(['pending', 'processing', 'completed', 'failed']),
  requestedAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  errorMessage: z.string().nullable(),
  affectedRowCounts: z.record(z.string(), z.number()).nullable(),
  note: z.string().nullable(),
});

export const conversionIdParamSchema = z.object({
  conversionId: z.string().uuid(),
});

export type CreateCurrencyConversionBody = z.infer<typeof createCurrencyConversionBodySchema>;
export type CurrencyConversionBatchResponse = z.infer<typeof currencyConversionBatchResponseSchema>;
export type ConversionIdParam = z.infer<typeof conversionIdParamSchema>;
