import { z } from '@hono/zod-openapi';

import { DENTIST } from '../../../config/constants';
import {
  createPaginatedResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const phoneSchema = z
  .string()
  .max(DENTIST.PHONE_MAX_LENGTH)
  .regex(/^[+\d\s()-]*$/, 'Invalid phone format')
  .optional()
  .nullable();

export const createDentistSchema = z.object({
  userId: z.string(),
  licenseNumber: sanitizedString(undefined, DENTIST.LICENSE_NUMBER_MAX_LENGTH)
    .optional()
    .nullable(),
  specialization: sanitizedString(undefined, DENTIST.SPECIALIZATION_MAX_LENGTH)
    .optional()
    .nullable(),
  phone: phoneSchema,
  bio: sanitizedString(undefined, DENTIST.BIO_MAX_LENGTH).optional().nullable(),
});

export const updateDentistSchema = z.object({
  licenseNumber: sanitizedString(undefined, DENTIST.LICENSE_NUMBER_MAX_LENGTH)
    .optional()
    .nullable(),
  specialization: sanitizedString(undefined, DENTIST.SPECIALIZATION_MAX_LENGTH)
    .optional()
    .nullable(),
  phone: phoneSchema,
  bio: sanitizedString(undefined, DENTIST.BIO_MAX_LENGTH).optional().nullable(),
});

export const dentistStatusSchema = z.enum(['active', 'pending']);

export const dentistResponseSchema = z.object({
  id: z.string(),
  userId: z.string().nullish(),
  licenseNumber: z.string().nullish(),
  specialization: z.string().nullish(),
  phone: z.string().nullish(),
  bio: z.string().nullish(),
  organizationId: z.string(),
  status: dentistStatusSchema,
  invitationId: z.string().nullish(),
  invitationEmail: z.string().nullish(),
  invitationExpiresAt: z.coerce.date().nullish(),
  invitationCreatedAt: z.coerce.date().nullish(),
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      image: z.string().nullish(),
    })
    .nullish(),
  ...timestampsSchema,
});

export const dentistSummarySchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  specialization: z.string().nullish(),
  user: z.object({
    id: z.string(),
    name: z.string(),
    image: z.string().nullish(),
  }),
});

export const dentistScheduleSlotSchema = z.object({
  appointmentId: z.uuid(),
  patientId: z.uuid(),
  patientName: z.string(),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
  status: z.string(),
  treatmentPlanId: z.uuid().nullish(),
  treatmentPlanTitle: z.string().nullish(),
});

export const dentistScheduleResponseSchema = z.object({
  dentistId: z.uuid(),
  slots: z.array(dentistScheduleSlotSchema),
});

export const dentistListResponseSchema = createPaginatedResponseSchema(dentistResponseSchema);
export const dentistSummaryListResponseSchema = createPaginatedResponseSchema(dentistSummarySchema);

export const dentistQuerySchema = z.object({
  search: z.string().optional(),
  specialization: z.string().optional(),
});

export const scheduleQuerySchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

export type DentistQueryFilters = z.infer<typeof dentistQuerySchema>;
export type CreateDentistInput = z.infer<typeof createDentistSchema>;
export type UpdateDentistInput = z.infer<typeof updateDentistSchema>;
export type DentistResponse = z.infer<typeof dentistResponseSchema>;
export type DentistStatus = z.infer<typeof dentistStatusSchema>;
export type DentistSummary = z.infer<typeof dentistSummarySchema>;
export type DentistScheduleSlot = z.infer<typeof dentistScheduleSlotSchema>;
export type DentistScheduleResponse = z.infer<typeof dentistScheduleResponseSchema>;
