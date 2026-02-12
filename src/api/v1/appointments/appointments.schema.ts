import { z } from '@hono/zod-openapi';

import { APPOINTMENT } from '../../../config/constants';
import {
  booleanQueryParam,
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

export const appointmentStatusSchema = z.enum([
  'scheduled',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
  'late',
]);

export const createAppointmentSchema = z
  .object({
    patientId: z.uuid(),
    dentistId: z.uuid(),
    branchId: z.uuid().optional().nullable(),
    visitId: z.uuid().optional().nullable(),
    title: sanitizedString(undefined, APPOINTMENT.TITLE_MAX_LENGTH).optional().nullable(),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    status: appointmentStatusSchema.optional(),
    notes: sanitizedString(undefined, APPOINTMENT.NOTES_MAX_LENGTH).optional().nullable(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

export const updateAppointmentSchema = z
  .object({
    dentistId: z.uuid().optional(),
    branchId: z.uuid().optional().nullable(),
    visitId: z.uuid().optional().nullable(),
    title: sanitizedString(undefined, APPOINTMENT.TITLE_MAX_LENGTH).optional().nullable(),
    startTime: z.coerce.date().optional(),
    endTime: z.coerce.date().optional(),
    status: appointmentStatusSchema.optional(),
    notes: sanitizedString(undefined, APPOINTMENT.NOTES_MAX_LENGTH).optional().nullable(),
    cancellationReason: sanitizedString(undefined, APPOINTMENT.CANCELLATION_REASON_MAX_LENGTH)
      .optional()
      .nullable(),
  })
  .refine(
    (data) => {
      if (data.startTime && data.endTime) {
        return data.endTime > data.startTime;
      }
      return true;
    },
    {
      message: 'End time must be after start time',
      path: ['endTime'],
    }
  );

export const invoiceStatusSchema = z.enum([
  'draft',
  'pending',
  'partial',
  'paid',
  'overdue',
  'cancelled',
]);

export const appointmentReadOnlyReasonSchema = z.enum([
  'DENTIST_ARCHIVED',
  'PATIENT_ARCHIVED',
]);

export const appointmentResponseSchema = z.object({
  id: z.uuid(),
  patientId: z.uuid(),
  dentistId: z.uuid(),
  branchId: z.uuid().nullish(),
  visitId: z.uuid().nullish(),
  organizationId: z.string(),
  title: z.string().nullish(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  status: appointmentStatusSchema,
  notes: z.string().nullish(),
  cancellationReason: z.string().nullish(),
  patient: z
    .object({
      id: z.uuid(),
      firstName: z.string(),
      lastName: z.string(),
      photoUrl: z.string().nullish(),
    })
    .optional(),
  dentist: z
    .object({
      id: z.uuid(),
      userId: z.string(),
      specialization: z.string().nullish(),
      user: z.object({
        id: z.string(),
        name: z.string(),
        image: z.string().nullish(),
      }),
    })
    .optional(),
  invoiceId: z.uuid().nullish(),
  invoiceStatus: invoiceStatusSchema.nullish(),
  isReadOnly: z.boolean(),
  readOnlyReasons: z.array(appointmentReadOnlyReasonSchema),
  ...timestampsSchema,
});

export const appointmentListResponseSchema =
  createPaginatedResponseSchema(appointmentResponseSchema);

export const appointmentSortByValues = ['createdAt', 'startTime', 'endTime', 'status'] as const;
export type AppointmentSortBy = (typeof appointmentSortByValues)[number];

export const appointmentQuerySchema = z.object({
  patientId: z.uuid().optional(),
  dentistId: z.uuid().optional(),
  branchId: z.uuid().optional(),
  status: appointmentStatusSchema.optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  upcoming: booleanQueryParam().optional(),
  past: booleanQueryParam().optional(),
  excludeFinished: booleanQueryParam().optional(),
  sortBy: createSortBySchema(appointmentSortByValues),
  sortOrder: sortOrderSchema,
});

export const checkConflictSchema = z
  .object({
    patientId: z.uuid(),
    dentistId: z.uuid().optional(),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    excludeAppointmentId: z.uuid().optional(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

export const checkConflictResponseSchema = z.object({
  hasConflict: z.boolean(),
});

export type AppointmentQueryFilters = z.infer<typeof appointmentQuerySchema>;
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type AppointmentResponse = z.infer<typeof appointmentResponseSchema>;
export type AppointmentReadOnlyReason = z.infer<typeof appointmentReadOnlyReasonSchema>;
export type CheckConflictInput = z.infer<typeof checkConflictSchema>;
export type CheckConflictResponse = z.infer<typeof checkConflictResponseSchema>;
