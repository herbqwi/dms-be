import { z } from 'zod';

import {
  createPaginatedResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const PATIENT = {
  NAME_MIN_LENGTH: 1,
  NAME_MAX_LENGTH: 100,
  CUSTOM_ID_MAX_LENGTH: 50,
  PHONE_MAX_LENGTH: 20,
  EMAIL_MAX_LENGTH: 255,
  ADDRESS_MAX_LENGTH: 500,
  CITY_MAX_LENGTH: 100,
  STATE_MAX_LENGTH: 100,
  POSTAL_CODE_MAX_LENGTH: 20,
  COUNTRY_MAX_LENGTH: 100,
  NOTES_MAX_LENGTH: 2000,
} as const;

const phoneSchema = z
  .string()
  .max(PATIENT.PHONE_MAX_LENGTH)
  .regex(/^[+\d\s()-]*$/, 'Invalid phone format')
  .optional()
  .nullable();

const genderSchema = z.enum(['male', 'female', 'other']).optional().nullable();

export const createPatientSchema = z.object({
  customId: sanitizedString(undefined, PATIENT.CUSTOM_ID_MAX_LENGTH).optional().nullable(),
  firstName: sanitizedString(PATIENT.NAME_MIN_LENGTH, PATIENT.NAME_MAX_LENGTH),
  lastName: sanitizedString(PATIENT.NAME_MIN_LENGTH, PATIENT.NAME_MAX_LENGTH),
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
});

export const updatePatientSchema = createPatientSchema.partial();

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
  ...timestampsSchema,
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

export const patientQuerySchema = z.object({
  search: z.string().optional(),
  primaryDentistId: z.uuid().optional(),
});

export type PatientQueryFilters = z.infer<typeof patientQuerySchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type PatientResponse = z.infer<typeof patientResponseSchema>;
export type PatientSummary = z.infer<typeof patientSummarySchema>;
