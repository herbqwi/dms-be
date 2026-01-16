import { z } from '@hono/zod-openapi';

export const ownedClinicSchema = z.object({
  id: z.string().openapi({ example: 'org_123' }),
  name: z.string().openapi({ example: 'My Dental Clinic' }),
  slug: z.string().openapi({ example: 'my-dental-clinic' }),
});

export const ownedClinicsResponseSchema = z.object({
  clinics: z.array(ownedClinicSchema),
  isOwner: z.boolean().openapi({ example: true }),
});

export const eligibleOwnerSchema = z.object({
  id: z.string().openapi({ example: 'member_123' }),
  userId: z.string().openapi({ example: 'user_456' }),
  name: z.string().openapi({ example: 'John Doe' }),
  email: z.string().email().openapi({ example: 'john@example.com' }),
  image: z.string().nullable().openapi({ example: 'https://example.com/avatar.jpg' }),
  organizationId: z.string().openapi({ example: 'org_123' }),
  organizationName: z.string().openapi({ example: 'My Dental Clinic' }),
  role: z.string().openapi({ example: 'admin' }),
});

export const eligibleOwnersResponseSchema = z.object({
  owners: z.array(eligibleOwnerSchema),
});

export const initiateAccountDeletionBodySchema = z.object({
  newOwnerId: z.string().optional().openapi({
    example: 'user_456',
    description:
      'User ID of the new owner to transfer clinics to. If not provided, clinics will be deleted.',
  }),
  confirmEmail: z.string().email().openapi({
    example: 'user@example.com',
    description: 'User must confirm with their own email address',
  }),
});

export const initiateAccountDeletionResponseSchema = z.object({
  success: z.boolean().openapi({ example: true }),
  message: z.string().openapi({ example: 'Account deleted successfully' }),
  clinicsDeleted: z.boolean().optional().openapi({ example: false }),
  ownershipTransferred: z.boolean().optional().openapi({ example: true }),
});

export type OwnedClinicsResponse = z.infer<typeof ownedClinicsResponseSchema>;
export type EligibleOwner = z.infer<typeof eligibleOwnerSchema>;
export type EligibleOwnersResponse = z.infer<typeof eligibleOwnersResponseSchema>;
export type InitiateAccountDeletionBody = z.infer<typeof initiateAccountDeletionBodySchema>;
export type InitiateAccountDeletionResponse = z.infer<typeof initiateAccountDeletionResponseSchema>;
