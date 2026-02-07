import { z } from '@hono/zod-openapi';

import {
  createPaginatedResponseSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

export const exportEntityTypeSchema = z.enum(['payments', 'invoices']);
export const exportFileFormatSchema = z.enum(['csv', 'xlsx']);
export const exportJobStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
]);
export const exportDurationSchema = z.enum([
  'last_day',
  'last_week',
  'last_month',
  'last_year',
  'all_time',
]);

export const createExportJobSchema = z.object({
  entityType: exportEntityTypeSchema,
  format: exportFileFormatSchema.default('csv'),
  duration: exportDurationSchema.default('all_time'),
  branchId: z.uuid().optional(),
});

export const exportJobResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.string(),
  createdByUserId: z.string(),
  createdByName: z.string().nullable(),
  entityType: exportEntityTypeSchema,
  format: exportFileFormatSchema,
  status: exportJobStatusSchema,
  duration: exportDurationSchema,
  branchId: z.uuid().nullable(),
  branchName: z.string().nullable(),
  fileName: z.string().nullable(),
  fileSizeBytes: z.number().int().nullable(),
  rowCount: z.number().int(),
  errorMessage: z.string().nullable(),
  startedAt: z.union([z.string(), z.date()]).nullable(),
  finishedAt: z.union([z.string(), z.date()]).nullable(),
  ...timestampsSchema,
});

export const exportJobListResponseSchema = createPaginatedResponseSchema(exportJobResponseSchema);

export const exportJobQuerySchema = z.object({
  status: exportJobStatusSchema.optional(),
  entityType: exportEntityTypeSchema.optional(),
});

export type ExportEntityType = z.infer<typeof exportEntityTypeSchema>;
export type ExportFileFormat = z.infer<typeof exportFileFormatSchema>;
export type ExportJobStatus = z.infer<typeof exportJobStatusSchema>;
export type ExportDuration = z.infer<typeof exportDurationSchema>;
export type CreateExportJobInput = z.infer<typeof createExportJobSchema>;
export type ExportJobResponse = z.infer<typeof exportJobResponseSchema>;
export type ExportJobQuery = z.infer<typeof exportJobQuerySchema>;
