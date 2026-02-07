import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth.schema';
import { branch } from './branches.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';

export const exportEntityTypeEnum = pgEnum('export_entity_type', ['payments', 'invoices']);
export const exportFileFormatEnum = pgEnum('export_file_format', ['csv', 'xlsx']);
export const exportJobStatusEnum = pgEnum('export_job_status', [
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
]);
export const exportDurationEnum = pgEnum('export_duration', [
  'last_day',
  'last_week',
  'last_month',
  'last_year',
  'all_time',
]);

export const exportJob = pgTable(
  'export_job',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    entityType: exportEntityTypeEnum('entity_type').notNull(),
    format: exportFileFormatEnum('format').notNull(),
    status: exportJobStatusEnum('status').notNull().default('pending'),
    duration: exportDurationEnum('duration').notNull(),
    branchId: uuid('branch_id').references(() => branch.id, { onDelete: 'set null' }),
    fileName: text('file_name'),
    fileRelativePath: text('file_relative_path'),
    fileSizeBytes: integer('file_size_bytes'),
    rowCount: integer('row_count').notNull().default(0),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('export_job_org_created_at_idx').on(table.organizationId, table.createdAt),
    index('export_job_org_status_idx').on(table.organizationId, table.status),
    index('export_job_created_by_user_idx').on(table.createdByUserId),
    index('export_job_branch_idx').on(table.branchId),
  ]
);

export type ExportEntityType = (typeof exportEntityTypeEnum.enumValues)[number];
export type ExportFileFormat = (typeof exportFileFormatEnum.enumValues)[number];
export type ExportJobStatus = (typeof exportJobStatusEnum.enumValues)[number];
export type ExportDuration = (typeof exportDurationEnum.enumValues)[number];
export type ExportJob = typeof exportJob.$inferSelect;
export type NewExportJob = typeof exportJob.$inferInsert;
