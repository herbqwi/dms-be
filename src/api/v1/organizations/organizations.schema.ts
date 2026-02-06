import { z } from '@hono/zod-openapi';

import { paginationQuerySchema } from '../../../lib/pagination';
import { createSortBySchema, sortOrderSchema } from '../../../lib/schema-helpers';

export const organizationWithOwnerSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().nullable(),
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
