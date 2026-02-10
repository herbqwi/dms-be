import { z } from '@hono/zod-openapi';

import { timestampsSchema } from '../../../lib/schema-helpers';

export const linkPatientSchema = z
  .object({
    code: z.string().min(1).optional(),
    token: z.string().uuid().optional(),
  })
  .refine((data) => data.code || data.token, {
    message: 'Either code or token must be provided',
  });

export const linkPatientResponseSchema = z.object({
  patientId: z.string(),
  organizationId: z.string(),
  clinicName: z.string(),
});

export const patientVisitResponseSchema = z.object({
  id: z.uuid(),
  title: z.string().nullish(),
  status: z.string(),
  scheduledAt: z.string().nullish(),
  completedAt: z.string().nullish(),
  dentistName: z.string().nullish(),
  clinicName: z.string(),
  clinicLogo: z.string().nullish(),
  branchName: z.string().nullish(),
  organizationId: z.string(),
  ...timestampsSchema,
});

export const patientVisitsResponseSchema = z.object({
  data: z.array(patientVisitResponseSchema),
  meta: z.object({
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
    totalPages: z.number().int(),
    hasNextPage: z.boolean(),
    hasPrevPage: z.boolean(),
  }),
});

export const patientVisitsQuerySchema = z.object({
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const patientClinicResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  logo: z.string().nullish(),
  branches: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      phone: z.string().nullish(),
      address: z.string().nullish(),
      city: z.string().nullish(),
    })
  ),
});

export const patientClinicsResponseSchema = z.object({
  data: z.array(patientClinicResponseSchema),
});

export const patientNotificationResponseSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  titleKey: z.string(),
  descriptionKey: z.string(),
  metadata: z.record(z.string(), z.union([z.string(), z.number()])).nullish(),
  isRead: z.boolean(),
  organizationId: z.string(),
  clinicName: z.string().nullish(),
  ...timestampsSchema,
});

export const patientNotificationsResponseSchema = z.object({
  data: z.array(patientNotificationResponseSchema),
  meta: z.object({
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
    totalPages: z.number().int(),
    hasNextPage: z.boolean(),
    hasPrevPage: z.boolean(),
  }),
});

export const patientNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const patientLinkedRecordSchema = z.object({
  patientId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  clinicName: z.string(),
  organizationId: z.string(),
});

export const patientProfileResponseSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullish(),
  linkedPatients: z.array(patientLinkedRecordSchema),
});

export type LinkPatientInput = z.infer<typeof linkPatientSchema>;
export type PatientVisitResponse = z.infer<typeof patientVisitResponseSchema>;
export type PatientClinicResponse = z.infer<typeof patientClinicResponseSchema>;
export type PatientProfileResponse = z.infer<typeof patientProfileResponseSchema>;
