import { z } from '@hono/zod-openapi';

import { DENTIST } from '../../../config/constants';
import {
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const phoneSchema = z
  .string()
  .max(DENTIST.PHONE_MAX_LENGTH)
  .regex(/^[+\d\s()-]*$/, 'Invalid phone format')
  .optional()
  .nullable();

export const createDentistSchema = z.object({
  memberId: z.string(),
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
  commissionRate: z.number().int().min(0).max(100).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const dentistResponseSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  userId: z.string(),
  licenseNumber: z.string().nullish(),
  specialization: z.string().nullish(),
  phone: z.string().nullish(),
  bio: z.string().nullish(),
  commissionRate: z.number().int().min(0).max(100),
  color: z.string(),
  organizationId: z.string(),
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullish(),
  }),
  ...timestampsSchema,
});

export const dentistSummarySchema = z.object({
  id: z.uuid(),
  memberId: z.string(),
  userId: z.string(),
  specialization: z.string().nullish(),
  color: z.string(),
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
  visitId: z.uuid().nullish(),
  visitTitle: z.string().nullish(),
});

export const dentistScheduleResponseSchema = z.object({
  dentistId: z.uuid(),
  slots: z.array(dentistScheduleSlotSchema),
});

export const dentistListResponseSchema = createPaginatedResponseSchema(dentistResponseSchema);
export const dentistSummaryListResponseSchema = createPaginatedResponseSchema(dentistSummarySchema);

export const dentistSortByValues = ['createdAt', 'name', 'phone', 'commissionRate'] as const;
export type DentistSortBy = (typeof dentistSortByValues)[number];

export const dentistQuerySchema = z.object({
  search: z.string().optional(),
  specialization: z.string().optional(),
  hasCommission: z.enum(['true', 'false']).optional(),
  mustInclude: z.string().optional(),
  sortBy: createSortBySchema(dentistSortByValues),
  sortOrder: sortOrderSchema,
});

export const scheduleQuerySchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

export const eligibleMemberSchema = z.object({
  memberId: z.string(),
  userId: z.string(),
  role: z.string(),
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullish(),
  }),
});

export const eligibleMembersResponseSchema = z.array(eligibleMemberSchema);

export const promoteMemberSchema = z.object({
  memberId: z.string(),
});

export type DentistQueryFilters = z.infer<typeof dentistQuerySchema>;
export type CreateDentistInput = z.infer<typeof createDentistSchema>;
export type UpdateDentistInput = z.infer<typeof updateDentistSchema>;
export type DentistResponse = z.infer<typeof dentistResponseSchema>;
export type DentistSummary = z.infer<typeof dentistSummarySchema>;
export type DentistScheduleSlot = z.infer<typeof dentistScheduleSlotSchema>;
export type DentistScheduleResponse = z.infer<typeof dentistScheduleResponseSchema>;
export type EligibleMember = z.infer<typeof eligibleMemberSchema>;
export type PromoteMemberInput = z.infer<typeof promoteMemberSchema>;
