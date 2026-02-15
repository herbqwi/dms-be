import { z } from '@hono/zod-openapi';

import { PATIENT } from '../../../config/constants';
import { createFilterableQuerySchema } from '../../../lib/filters';
import {
  booleanQueryParam,
  createPaginatedResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';
import { PATIENT_FILTER_REGISTRY } from './patients.helpers';

const phoneSchema = z
  .string()
  .max(PATIENT.PHONE_MAX_LENGTH)
  .regex(/^[+\d\s()-]*$/, 'Invalid phone format')
  .optional()
  .nullable();

const genderSchema = z.enum(['male', 'female', 'other']).optional().nullable();

export const patientStatusSchema = z.enum(['active', 'followUp', 'completed', 'inactive']);

export const createPatientSchema = z.object({
  customId: sanitizedString(undefined, PATIENT.CUSTOM_ID_MAX_LENGTH).optional().nullable(),
  firstName: sanitizedString(PATIENT.NAME_MIN_LENGTH, PATIENT.NAME_MAX_LENGTH),
  lastName: sanitizedString(undefined, PATIENT.NAME_MAX_LENGTH),
  dateOfBirth: z.coerce.date().optional().nullable(),
  gender: genderSchema,
  email: z.email().max(PATIENT.EMAIL_MAX_LENGTH).optional().nullable(),
  phone: phoneSchema,
  address: sanitizedString(undefined, PATIENT.ADDRESS_MAX_LENGTH).optional().nullable(),
  city: sanitizedString(undefined, PATIENT.CITY_MAX_LENGTH).optional().nullable(),
  state: sanitizedString(undefined, PATIENT.STATE_MAX_LENGTH).optional().nullable(),
  postalCode: sanitizedString(undefined, PATIENT.POSTAL_CODE_MAX_LENGTH).optional().nullable(),
  country: sanitizedString(undefined, PATIENT.COUNTRY_MAX_LENGTH).optional().nullable(),
  photoUrl: z.url().optional().nullable(),
  notes: sanitizedString(undefined, PATIENT.NOTES_MAX_LENGTH).optional().nullable(),
  primaryDentistId: z.uuid().optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updatePatientSchema = createPatientSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const patientResponseSchema = z.object({
  id: z.uuid(),
  customId: z.string().nullish(),
  firstName: z.string(),
  lastName: z.string(),
  dateOfBirth: z.string().nullish(),
  age: z.number().int().min(0).nullish(),
  gender: z.enum(['male', 'female', 'other']).nullish(),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  postalCode: z.string().nullish(),
  country: z.string().nullish(),
  photoUrl: z.string().nullish(),
  notes: z.string().nullish(),
  primaryDentistId: z.uuid().nullish(),
  organizationId: z.string(),
  isActive: z.boolean(),
  userId: z.string().nullish(),
  linkCode: z.string(),
  linkToken: z.string(),
  status: patientStatusSchema.optional(),
  totalPaid: z.number().int().default(0),
  totalUnpaid: z.number().int().default(0),
  lastVisitTitle: z.string().nullish(),
  allergies: z
    .array(
      z.object({
        id: z.uuid(),
        allergyId: z.uuid(),
        name: z.string(),
        description: z.string().nullish(),
        dangerLevel: z.enum(['danger', 'normal']),
      })
    )
    .default([]),
  hasDangerAllergy: z.boolean().default(false),
  ...timestampsSchema,
});

export const regenerateLinkResponseSchema = z.object({
  linkCode: z.string(),
  linkToken: z.string(),
});

export const patientSummarySchema = z.object({
  id: z.uuid(),
  customId: z.string().nullish(),
  firstName: z.string(),
  lastName: z.string(),
  photoUrl: z.string().nullish(),
});

export const patientListResponseSchema = createPaginatedResponseSchema(patientResponseSchema);
export const patientSummaryListResponseSchema = createPaginatedResponseSchema(patientSummarySchema);

export const patientQuerySchema = createFilterableQuerySchema(PATIENT_FILTER_REGISTRY).extend({
  primaryDentistId: z.uuid().optional(),
  visitedByDentistId: z.uuid().optional(),
  isActive: booleanQueryParam().optional(),
  status: patientStatusSchema.optional(),
  mustInclude: z.string().optional(),
});

export const toothHistoryQuerySchema = z.object({
  toothNumber: z.coerce.number().int().min(11).max(48).optional(),
});

export const toothHistoryTreatmentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string().nullish(),
  color: z.string(),
  isActive: z.boolean(),
});

export const toothHistoryItemSchema = z.object({
  toothNumber: z.number().int(),
  treatment: toothHistoryTreatmentSchema,
  visitId: z.uuid(),
  visitTitle: z.string().nullish(),
  scheduledAt: z.string().nullish(),
  completedAt: z.string().nullish(),
  createdAt: z.string(),
});

export const toothHistoryResponseSchema = z.object({
  data: z.array(toothHistoryItemSchema),
});

export const patientDentistSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  specialization: z.string().nullish(),
  color: z.string(),
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      image: z.string().nullish(),
    })
    .nullish(),
});

export const patientDentistsResponseSchema = z.array(patientDentistSchema);

export type PatientQueryFilters = z.infer<typeof patientQuerySchema>;
export type PatientStatus = z.infer<typeof patientStatusSchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type PatientResponse = z.infer<typeof patientResponseSchema>;
export type PatientSummary = z.infer<typeof patientSummarySchema>;
export type ToothHistoryQuery = z.infer<typeof toothHistoryQuerySchema>;
export type ToothHistoryItem = z.infer<typeof toothHistoryItemSchema>;
export type ToothHistoryResponse = z.infer<typeof toothHistoryResponseSchema>;
export type PatientDentist = z.infer<typeof patientDentistSchema>;
