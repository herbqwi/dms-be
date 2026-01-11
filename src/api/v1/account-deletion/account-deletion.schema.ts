import { z } from '@hono/zod-openapi';

export const pendingDeletionStatusSchema = z.enum(['pending', 'completed', 'cancelled']);

export const ownedClinicSchema = z.object({
  id: z.string().openapi({ example: 'org_123' }),
  name: z.string().openapi({ example: 'My Dental Clinic' }),
  slug: z.string().openapi({ example: 'my-dental-clinic' }),
});

export const ownedClinicsResponseSchema = z.object({
  clinics: z.array(ownedClinicSchema),
  isOwner: z.boolean().openapi({ example: true }),
});

export const pendingDeletionStatusResponseSchema = z.object({
  hasPendingDeletion: z.boolean().openapi({ example: true }),
  pendingDeletion: z
    .object({
      id: z.string().openapi({ example: 'pd_123' }),
      newOwnerEmail: z.string().email().openapi({ example: 'newowner@example.com' }),
      status: pendingDeletionStatusSchema.openapi({ example: 'pending' }),
      createdAt: z.string().openapi({ example: '2024-01-15T00:00:00.000Z' }),
    })
    .nullable(),
});

export const initiateAccountDeletionBodySchema = z.object({
  newOwnerEmail: z.string().email().optional().openapi({
    example: 'newowner@example.com',
    description:
      'Email of the new owner to transfer clinics to. If not provided, clinics will be deleted.',
  }),
  confirmEmail: z.string().email().openapi({
    example: 'user@example.com',
    description: 'User must confirm with their own email address',
  }),
});

export const initiateAccountDeletionResponseSchema = z.object({
  success: z.boolean().openapi({ example: true }),
  message: z.string().openapi({ example: 'Account deletion initiated' }),
  pendingDeletionId: z.string().optional().openapi({ example: 'pd_123' }),
  clinicsDeleted: z.boolean().optional().openapi({ example: false }),
});

export const cancelAccountDeletionResponseSchema = z.object({
  success: z.boolean().openapi({ example: true }),
  message: z.string().openapi({ example: 'Account deletion cancelled' }),
});

export const acceptOwnershipTransferBodySchema = z.object({
  invitationId: z.string().openapi({
    example: 'inv_123',
    description: 'The ID of the owner invitation to accept',
  }),
});

export const acceptOwnershipTransferResponseSchema = z.object({
  success: z.boolean().openapi({ example: true }),
  message: z.string().openapi({ example: 'Ownership transferred successfully' }),
  organizationId: z.string().openapi({ example: 'org_123' }),
});

export type OwnedClinicsResponse = z.infer<typeof ownedClinicsResponseSchema>;
export type PendingDeletionStatusResponse = z.infer<typeof pendingDeletionStatusResponseSchema>;
export type InitiateAccountDeletionBody = z.infer<typeof initiateAccountDeletionBodySchema>;
export type InitiateAccountDeletionResponse = z.infer<typeof initiateAccountDeletionResponseSchema>;
export type CancelAccountDeletionResponse = z.infer<typeof cancelAccountDeletionResponseSchema>;
export type AcceptOwnershipTransferBody = z.infer<typeof acceptOwnershipTransferBodySchema>;
export type AcceptOwnershipTransferResponse = z.infer<typeof acceptOwnershipTransferResponseSchema>;
