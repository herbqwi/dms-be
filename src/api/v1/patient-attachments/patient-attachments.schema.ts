import { z } from '@hono/zod-openapi';

import {
  createPaginatedResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const ATTACHMENT = {
  FILENAME_MAX_LENGTH: 255,
  NOTES_MAX_LENGTH: 500,
} as const;

export const createPatientAttachmentSchema = z.object({
  patientId: z.uuid(),
  key: z.string().min(1),
  filename: sanitizedString(1, ATTACHMENT.FILENAME_MAX_LENGTH),
  contentType: z.string().min(1),
  size: z.number().int().min(0),
  thumbnailKey: z.string().optional().nullable(),
  notes: sanitizedString(undefined, ATTACHMENT.NOTES_MAX_LENGTH).optional().nullable(),
});

export const updatePatientAttachmentSchema = z.object({
  notes: sanitizedString(undefined, ATTACHMENT.NOTES_MAX_LENGTH).optional().nullable(),
});

export const patientAttachmentResponseSchema = z.object({
  id: z.uuid(),
  patientId: z.uuid(),
  organizationId: z.string(),
  key: z.string(),
  filename: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  thumbnailKey: z.string().nullish(),
  notes: z.string().nullish(),
  url: z.string(),
  thumbnailUrl: z.string().nullish(),
  ...timestampsSchema,
});

export const patientAttachmentListResponseSchema = createPaginatedResponseSchema(
  patientAttachmentResponseSchema
);

export const patientAttachmentQuerySchema = z.object({
  patientId: z.uuid(),
});

export type PatientAttachmentQueryFilters = z.infer<typeof patientAttachmentQuerySchema>;
export type CreatePatientAttachmentInput = z.infer<typeof createPatientAttachmentSchema>;
export type UpdatePatientAttachmentInput = z.infer<typeof updatePatientAttachmentSchema>;
export type PatientAttachmentResponse = z.infer<typeof patientAttachmentResponseSchema>;
