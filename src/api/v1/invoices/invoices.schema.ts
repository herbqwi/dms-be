import { z } from '@hono/zod-openapi';

import { INVOICE } from '../../../config/constants';
import {
  createPaginatedResponseSchema,
  createSortBySchema,
  moneyInputSchema,
  moneyResponseSchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

const PAYMENT = {
  REFERENCE_MAX_LENGTH: 255,
  NOTES_MAX_LENGTH: 1000,
} as const;

export const invoiceStatusSchema = z.enum([
  'draft',
  'pending',
  'partial',
  'paid',
  'overdue',
  'cancelled',
]);
export const paymentMethodSchema = z.string();

export const createInvoiceSchema = z.object({
  patientId: z.uuid(),
  visitId: z.uuid().optional().nullable(),
  title: sanitizedString(1, 255),
  totalAmount: moneyInputSchema,
  dueDate: z.iso.datetime().optional().nullable(),
  notes: sanitizedString(undefined, INVOICE.NOTES_MAX_LENGTH).optional().nullable(),
});

export const updateInvoiceSchema = z.object({
  title: sanitizedString(1, 255).optional(),
  totalAmount: moneyInputSchema.optional(),
  dueDate: z.iso.datetime().optional().nullable(),
  status: invoiceStatusSchema.optional(),
  notes: sanitizedString(undefined, INVOICE.NOTES_MAX_LENGTH).optional().nullable(),
});

export const createPaymentSchema = z.object({
  amount: moneyInputSchema,
  paymentMethod: paymentMethodSchema,
  reference: sanitizedString(undefined, PAYMENT.REFERENCE_MAX_LENGTH).optional().nullable(),
  receivedAt: z.iso.datetime().optional(),
  notes: sanitizedString(undefined, PAYMENT.NOTES_MAX_LENGTH).optional().nullable(),
});

export const paymentResponseSchema = z.object({
  id: z.uuid(),
  invoiceId: z.uuid(),
  organizationId: z.string(),
  paymentNumber: z.number().int(),
  amount: moneyResponseSchema,
  paymentMethod: paymentMethodSchema,
  reference: z.string().nullish(),
  receivedAt: z.union([z.string(), z.date()]),
  notes: z.string().nullish(),
  ...timestampsSchema,
});

export const invoiceAppointmentSchema = z.object({
  id: z.uuid(),
  title: z.string().nullish(),
  startTime: z.union([z.string(), z.date()]),
  endTime: z.union([z.string(), z.date()]),
  dentistName: z.string().nullish(),
});

export const invoiceTreatmentSchema = z.object({
  id: z.uuid(),
  treatmentName: z.string(),
  toothNumber: z.number().int(),
  effectivePrice: moneyResponseSchema,
});

export const invoiceResponseSchema = z.object({
  id: z.uuid(),
  invoiceNumber: z.string(),
  patientId: z.uuid(),
  visitId: z.uuid().nullish(),
  organizationId: z.string(),
  title: z.string(),
  totalAmount: moneyResponseSchema,
  paidAmount: moneyResponseSchema,
  status: invoiceStatusSchema,
  dueDate: z.union([z.string(), z.date()]).nullish(),
  notes: z.string().nullish(),
  balance: moneyResponseSchema,
  patient: z
    .object({
      id: z.uuid(),
      firstName: z.string(),
      lastName: z.string(),
      address: z.string().nullish(),
    })
    .optional(),
  visit: z
    .object({
      id: z.uuid(),
      title: z.string().nullish(),
    })
    .nullish(),
  payments: z.array(paymentResponseSchema).optional(),
  appointments: z.array(invoiceAppointmentSchema).optional(),
  treatments: z.array(invoiceTreatmentSchema).optional(),
  totalDurationMinutes: z.number().int().optional(),
  ...timestampsSchema,
});

export const invoiceListResponseSchema = createPaginatedResponseSchema(invoiceResponseSchema);

export const cancelInvoiceResponseSchema = invoiceResponseSchema.extend({
  refundedAmount: moneyResponseSchema,
});

const validIncludes = ['payments', 'appointments'] as const;

export const invoiceIncludeSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((val) => {
    if (Array.isArray(val)) {
      return val
        .filter((v) => validIncludes.includes(v as (typeof validIncludes)[number]))
        .join(',');
    }
    return val;
  })
  .pipe(z.string().regex(/^(payments|appointments)(,(payments|appointments))*$/))
  .optional();

export const invoiceSortByValues = [
  'createdAt',
  'invoiceNumber',
  'totalAmount',
  'balance',
  'status',
] as const;
export type InvoiceSortBy = (typeof invoiceSortByValues)[number];

export const invoiceQuerySchema = z.object({
  patientId: z.uuid().optional(),
  visitId: z.uuid().optional(),
  status: invoiceStatusSchema.optional(),
  search: z.string().optional(),
  include: invoiceIncludeSchema,
  sortBy: createSortBySchema(invoiceSortByValues),
  sortOrder: sortOrderSchema,
});

export type InvoiceQueryFilters = z.infer<typeof invoiceQuerySchema>;
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type InvoiceResponse = z.infer<typeof invoiceResponseSchema>;
export type CancelInvoiceResponse = z.infer<typeof cancelInvoiceResponseSchema>;
export type PaymentResponse = z.infer<typeof paymentResponseSchema>;
export type InvoiceAppointmentResponse = z.infer<typeof invoiceAppointmentSchema>;
export type InvoiceTreatmentResponse = z.infer<typeof invoiceTreatmentSchema>;
