import { z } from '@hono/zod-openapi';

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

export const staffQuerySchema = z.object({
  search: z.string().optional(),
  role: z.string().optional(),
});

export type StaffQuery = z.infer<typeof staffQuerySchema>;
