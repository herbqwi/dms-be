import { subDays, subMonths, subWeeks, subYears } from 'date-fns';
import { and, asc, eq, gte, inArray, type SQL, sql } from 'drizzle-orm';
import XLSX from 'xlsx';

import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { Database } from '../../db';
import {
  branch,
  exportJob,
  invoice,
  patient,
  payment,
  paymentDistribution,
  visit,
} from '../../db/schema';
import { monetaryMapper } from '../../db/schema/helpers';
import { triggerExportReadyNotification } from '../notification-triggers';
import { broadcastDataInvalidationToOrganization } from '../sse';
import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';

interface ExportDataset {
  headers: string[];
  rows: Array<Record<string, string | number | null>>;
}

const EXPORT_ROOT = path.resolve(env.EXPORTS_DIR);
const MIN_EXPORT_PROCESSING_TIME_MS = 1000;

const sleep = async (ms: number): Promise<void> => {
  if (ms <= 0) {
    return;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
};

const waitForMinimumProcessingTime = async (startedAtMs: number): Promise<void> => {
  const elapsedMs = Date.now() - startedAtMs;
  const remainingMs = MIN_EXPORT_PROCESSING_TIME_MS - elapsedMs;
  await sleep(remainingMs);
};

const formatDate = (value: Date | string | null | undefined): string =>
  value ? new Date(value).toISOString() : '';

const getCutoffDate = (duration: typeof exportJob.$inferSelect.duration): Date | null => {
  const now = new Date();
  switch (duration) {
    case 'last_day':
      return subDays(now, 1);
    case 'last_week':
      return subWeeks(now, 1);
    case 'last_month':
      return subMonths(now, 1);
    case 'last_year':
      return subYears(now, 1);
    case 'all_time':
      return null;
    default:
      return null;
  }
};

const toRelativeExportPath = (organizationId: string, fileName: string): string =>
  path.posix.join(organizationId, fileName);

const toAbsoluteExportPath = (relativePath: string): string =>
  path.resolve(EXPORT_ROOT, ...relativePath.split('/'));

const escapeCsvValue = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) {
    return '';
  }

  const raw = String(value);
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replaceAll('"', '""')}"`;
  }
  return raw;
};

const isCancelled = async (db: Database, exportId: string): Promise<boolean> => {
  const current = await db.query.exportJob.findFirst({
    where: eq(exportJob.id, exportId),
    columns: { status: true },
  });
  return current?.status === 'cancelled';
};

const safelyDeleteFile = async (absolutePath: string): Promise<void> => {
  try {
    await unlink(absolutePath);
  } catch {
    void 0;
  }
};

const writeCsvFile = async (
  absolutePath: string,
  headers: string[],
  rows: Array<Record<string, string | number | null>>
) => {
  const lines: string[] = [];
  lines.push(headers.join(','));
  for (const row of rows) {
    const serialized = headers.map((header) => escapeCsvValue(row[header])).join(',');
    lines.push(serialized);
  }
  const content = `\uFEFF${lines.join('\n')}\n`;
  await Bun.write(absolutePath, content);
};

const writeXlsxFile = async (
  absolutePath: string,
  headers: string[],
  rows: Array<Record<string, string | number | null>>
) => {
  const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Export');
  XLSX.writeFile(workbook, absolutePath, { compression: true });
};

const buildPaymentsDataset = async (
  db: Database,
  job: typeof exportJob.$inferSelect
): Promise<ExportDataset> => {
  const conditions: SQL[] = [eq(payment.organizationId, job.organizationId)];
  const cutoffDate = getCutoffDate(job.duration);
  if (cutoffDate) {
    conditions.push(gte(payment.receivedAt, cutoffDate));
  }
  if (job.branchId) {
    conditions.push(eq(visit.branchId, job.branchId));
  }

  const whereClause = and(...conditions);

  const payments = await db
    .select({
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      paymentAmount: payment.amount,
      paymentMethod: payment.paymentMethod,
      paymentReference: payment.reference,
      paymentNotes: payment.notes,
      paymentReceivedAt: payment.receivedAt,
      paymentCreatedAt: payment.createdAt,
      paymentUpdatedAt: payment.updatedAt,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceTitle: invoice.title,
      invoiceStatus: invoice.status,
      invoiceTotalAmount: invoice.totalAmount,
      invoicePaidAmount:
        sql<string>`COALESCE((SELECT SUM(p2.amount) FROM payment p2 WHERE p2.invoice_id = ${invoice.id}), 0)::numeric(30,12)`
          .mapWith(monetaryMapper)
          .as('invoice_paid_amount'),
      invoiceDueDate: invoice.dueDate,
      patientId: patient.id,
      patientCustomId: patient.customId,
      patientFirstName: patient.firstName,
      patientLastName: patient.lastName,
      patientPhone: patient.phone,
      patientEmail: patient.email,
      patientAddress: patient.address,
      patientCity: patient.city,
      patientState: patient.state,
      patientCountry: patient.country,
      visitId: visit.id,
      visitTitle: visit.title,
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
    })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .innerJoin(patient, eq(invoice.patientId, patient.id))
    .leftJoin(visit, eq(invoice.visitId, visit.id))
    .leftJoin(branch, eq(visit.branchId, branch.id))
    .where(whereClause)
    .orderBy(asc(payment.receivedAt));

  const paymentIds = payments.map((item) => item.paymentId);
  const distributionMap = new Map<
    string,
    { totalAmount: string; dentistShareTotal: string; clinicShareTotal: string }
  >();

  if (paymentIds.length > 0) {
    const distributions = await db
      .select({
        paymentId: paymentDistribution.paymentId,
        totalAmount:
          sql<string>`COALESCE(SUM(${paymentDistribution.amount}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('total_amount'),
        dentistShareTotal:
          sql<string>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('dentist_share_total'),
        clinicShareTotal:
          sql<string>`COALESCE(SUM(${paymentDistribution.clinicShare}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('clinic_share_total'),
      })
      .from(paymentDistribution)
      .where(inArray(paymentDistribution.paymentId, paymentIds))
      .groupBy(paymentDistribution.paymentId);

    for (const item of distributions) {
      distributionMap.set(item.paymentId, {
        totalAmount: item.totalAmount ?? '0',
        dentistShareTotal: item.dentistShareTotal ?? '0',
        clinicShareTotal: item.clinicShareTotal ?? '0',
      });
    }
  }

  const headers = [
    'payment_id',
    'payment_number',
    'payment_received_at',
    'payment_amount',
    'payment_method',
    'payment_reference',
    'payment_notes',
    'invoice_id',
    'invoice_number',
    'invoice_title',
    'invoice_status',
    'invoice_total_amount',
    'invoice_paid_amount',
    'invoice_balance',
    'invoice_due_date',
    'patient_id',
    'patient_custom_id',
    'patient_first_name',
    'patient_last_name',
    'patient_phone',
    'patient_email',
    'patient_address',
    'patient_city',
    'patient_state',
    'patient_country',
    'visit_id',
    'visit_title',
    'branch_id',
    'branch_name',
    'branch_code',
    'distribution_total_amount',
    'dentist_share_total',
    'clinic_share_total',
    'payment_created_at',
    'payment_updated_at',
  ];

  const rows = payments.map((item) => {
    const distribution = distributionMap.get(item.paymentId);
    const invoiceBalance = parseFloat(item.invoiceTotalAmount) - parseFloat(item.invoicePaidAmount);
    return {
      payment_id: item.paymentId,
      payment_number: item.paymentNumber,
      payment_received_at: formatDate(item.paymentReceivedAt),
      payment_amount: item.paymentAmount,
      payment_method: item.paymentMethod ?? '',
      payment_reference: item.paymentReference ?? '',
      payment_notes: item.paymentNotes ?? '',
      invoice_id: item.invoiceId,
      invoice_number: item.invoiceNumber,
      invoice_title: item.invoiceTitle,
      invoice_status: item.invoiceStatus,
      invoice_total_amount: item.invoiceTotalAmount,
      invoice_paid_amount: item.invoicePaidAmount,
      invoice_balance: invoiceBalance,
      invoice_due_date: formatDate(item.invoiceDueDate),
      patient_id: item.patientId,
      patient_custom_id: item.patientCustomId ?? '',
      patient_first_name: item.patientFirstName,
      patient_last_name: item.patientLastName,
      patient_phone: item.patientPhone ?? '',
      patient_email: item.patientEmail ?? '',
      patient_address: item.patientAddress ?? '',
      patient_city: item.patientCity ?? '',
      patient_state: item.patientState ?? '',
      patient_country: item.patientCountry ?? '',
      visit_id: item.visitId ?? '',
      visit_title: item.visitTitle ?? '',
      branch_id: item.branchId ?? '',
      branch_name: item.branchName ?? '',
      branch_code: item.branchCode ?? '',
      distribution_total_amount: distribution?.totalAmount ?? '0',
      dentist_share_total: distribution?.dentistShareTotal ?? '0',
      clinic_share_total: distribution?.clinicShareTotal ?? '0',
      payment_created_at: formatDate(item.paymentCreatedAt),
      payment_updated_at: formatDate(item.paymentUpdatedAt),
    };
  });

  return { headers, rows };
};

const buildInvoicesDataset = async (
  db: Database,
  job: typeof exportJob.$inferSelect
): Promise<ExportDataset> => {
  const conditions: SQL[] = [eq(invoice.organizationId, job.organizationId)];
  const cutoffDate = getCutoffDate(job.duration);
  if (cutoffDate) {
    conditions.push(gte(invoice.createdAt, cutoffDate));
  }
  if (job.branchId) {
    conditions.push(eq(visit.branchId, job.branchId));
  }

  const whereClause = and(...conditions);

  const invoices = await db
    .select({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceTitle: invoice.title,
      invoiceStatus: invoice.status,
      invoiceTotalAmount: invoice.totalAmount,
      invoicePaidAmount:
        sql<string>`COALESCE((SELECT SUM(p2.amount) FROM payment p2 WHERE p2.invoice_id = ${invoice.id}), 0)::numeric(30,12)`
          .mapWith(monetaryMapper)
          .as('invoice_paid_amount'),
      invoiceDueDate: invoice.dueDate,
      invoiceNotes: invoice.notes,
      invoiceCreatedAt: invoice.createdAt,
      invoiceUpdatedAt: invoice.updatedAt,
      patientId: patient.id,
      patientCustomId: patient.customId,
      patientFirstName: patient.firstName,
      patientLastName: patient.lastName,
      patientPhone: patient.phone,
      patientEmail: patient.email,
      patientAddress: patient.address,
      patientCity: patient.city,
      patientState: patient.state,
      patientCountry: patient.country,
      visitId: visit.id,
      visitTitle: visit.title,
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
    })
    .from(invoice)
    .innerJoin(patient, eq(invoice.patientId, patient.id))
    .leftJoin(visit, eq(invoice.visitId, visit.id))
    .leftJoin(branch, eq(visit.branchId, branch.id))
    .where(whereClause)
    .orderBy(asc(invoice.createdAt));

  const invoiceIds = invoices.map((item) => item.invoiceId);
  const paymentSummaryByInvoice = new Map<
    string,
    { paymentCount: number; paymentTotalAmount: string; lastPaymentReceivedAt: string }
  >();

  if (invoiceIds.length > 0) {
    const paymentSummaries = await db
      .select({
        invoiceId: payment.invoiceId,
        paymentCount: sql<number>`COUNT(*)::integer`.as('payment_count'),
        paymentTotalAmount: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`
          .mapWith(monetaryMapper)
          .as('payment_total_amount'),
        lastPaymentReceivedAt: sql<Date | null>`MAX(${payment.receivedAt})`.as(
          'last_payment_received_at'
        ),
      })
      .from(payment)
      .where(inArray(payment.invoiceId, invoiceIds))
      .groupBy(payment.invoiceId);

    for (const summary of paymentSummaries) {
      paymentSummaryByInvoice.set(summary.invoiceId, {
        paymentCount: Number(summary.paymentCount ?? 0),
        paymentTotalAmount: summary.paymentTotalAmount ?? '0',
        lastPaymentReceivedAt: formatDate(summary.lastPaymentReceivedAt),
      });
    }
  }

  const headers = [
    'invoice_id',
    'invoice_number',
    'invoice_created_at',
    'invoice_status',
    'invoice_title',
    'invoice_total_amount',
    'invoice_paid_amount',
    'invoice_balance',
    'invoice_due_date',
    'invoice_notes',
    'patient_id',
    'patient_custom_id',
    'patient_first_name',
    'patient_last_name',
    'patient_phone',
    'patient_email',
    'patient_address',
    'patient_city',
    'patient_state',
    'patient_country',
    'visit_id',
    'visit_title',
    'branch_id',
    'branch_name',
    'branch_code',
    'payment_count',
    'payment_total_amount',
    'last_payment_received_at',
    'invoice_updated_at',
  ];

  const rows = invoices.map((item) => {
    const summary = paymentSummaryByInvoice.get(item.invoiceId);
    const invoiceBalance = parseFloat(item.invoiceTotalAmount) - parseFloat(item.invoicePaidAmount);
    return {
      invoice_id: item.invoiceId,
      invoice_number: item.invoiceNumber,
      invoice_created_at: formatDate(item.invoiceCreatedAt),
      invoice_status: item.invoiceStatus,
      invoice_title: item.invoiceTitle,
      invoice_total_amount: item.invoiceTotalAmount,
      invoice_paid_amount: item.invoicePaidAmount,
      invoice_balance: invoiceBalance,
      invoice_due_date: formatDate(item.invoiceDueDate),
      invoice_notes: item.invoiceNotes ?? '',
      patient_id: item.patientId,
      patient_custom_id: item.patientCustomId ?? '',
      patient_first_name: item.patientFirstName,
      patient_last_name: item.patientLastName,
      patient_phone: item.patientPhone ?? '',
      patient_email: item.patientEmail ?? '',
      patient_address: item.patientAddress ?? '',
      patient_city: item.patientCity ?? '',
      patient_state: item.patientState ?? '',
      patient_country: item.patientCountry ?? '',
      visit_id: item.visitId ?? '',
      visit_title: item.visitTitle ?? '',
      branch_id: item.branchId ?? '',
      branch_name: item.branchName ?? '',
      branch_code: item.branchCode ?? '',
      payment_count: summary?.paymentCount ?? 0,
      payment_total_amount: summary?.paymentTotalAmount ?? '0',
      last_payment_received_at: summary?.lastPaymentReceivedAt ?? '',
      invoice_updated_at: formatDate(item.invoiceUpdatedAt),
    };
  });

  return { headers, rows };
};

const buildDataset = async (
  db: Database,
  job: typeof exportJob.$inferSelect
): Promise<ExportDataset> => {
  if (job.entityType === 'payments') {
    return buildPaymentsDataset(db, job);
  }
  return buildInvoicesDataset(db, job);
};

const claimNextExportJob = async (db: Database): Promise<typeof exportJob.$inferSelect | null> => {
  return db.transaction(async (tx) => {
    const result = await tx.execute<{ id: string }>(sql`
      SELECT id
      FROM export_job
      WHERE status = 'pending'
      ORDER BY created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `);

    const candidate = result[0];
    if (!candidate) {
      return null;
    }

    const [claimed] = await tx
      .update(exportJob)
      .set({ status: 'processing', startedAt: new Date(), errorMessage: null })
      .where(and(eq(exportJob.id, candidate.id), eq(exportJob.status, 'pending')))
      .returning();

    return claimed ?? null;
  });
};

const markJobFailed = async (
  db: Database,
  exportId: string,
  errorMessage: string
): Promise<void> => {
  await db
    .update(exportJob)
    .set({
      status: 'failed',
      errorMessage,
      finishedAt: new Date(),
    })
    .where(and(eq(exportJob.id, exportId), eq(exportJob.status, 'processing')));
};

const markJobCompleted = async (
  db: Database,
  job: typeof exportJob.$inferSelect,
  dataset: ExportDataset,
  relativePath: string,
  fileName: string,
  fileSizeBytes: number
): Promise<boolean> => {
  const updated = await db
    .update(exportJob)
    .set({
      status: 'completed',
      fileName,
      fileRelativePath: relativePath,
      fileSizeBytes,
      rowCount: dataset.rows.length,
      finishedAt: new Date(),
      errorMessage: null,
    })
    .where(and(eq(exportJob.id, job.id), eq(exportJob.status, 'processing')))
    .returning({ id: exportJob.id });

  return (updated[0]?.id ?? null) !== null;
};

const processClaimedExportJob = async (
  db: Database,
  job: typeof exportJob.$inferSelect
): Promise<void> => {
  const processingStartedAtMs = Date.now();
  let absolutePath: string | null = null;

  try {
    if (await isCancelled(db, job.id)) {
      return;
    }

    const dataset = await buildDataset(db, job);

    if (await isCancelled(db, job.id)) {
      return;
    }

    const extension = job.format === 'xlsx' ? 'xlsx' : 'csv';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${job.entityType}-export-${timestamp}.${extension}`;
    const relativePath = toRelativeExportPath(job.organizationId, fileName);
    absolutePath = toAbsoluteExportPath(relativePath);

    await mkdir(path.dirname(absolutePath), { recursive: true });

    if (job.format === 'xlsx') {
      await writeXlsxFile(absolutePath, dataset.headers, dataset.rows);
    } else {
      await writeCsvFile(absolutePath, dataset.headers, dataset.rows);
    }

    if (await isCancelled(db, job.id)) {
      await safelyDeleteFile(absolutePath);
      return;
    }

    await waitForMinimumProcessingTime(processingStartedAtMs);

    const fileStats = await Bun.file(absolutePath).stat();
    const wasCompleted = await markJobCompleted(
      db,
      job,
      dataset,
      relativePath,
      fileName,
      fileStats.size
    );

    if (!wasCompleted) {
      await safelyDeleteFile(absolutePath);
      return;
    }

    await triggerExportReadyNotification(db, job.createdByUserId, job.organizationId, {
      exportId: job.id,
      entityType: job.entityType,
      format: job.format,
      fileName,
      rowCount: dataset.rows.length,
    });

    await broadcastDataInvalidationToOrganization(
      job.organizationId,
      'exports',
      'updated',
      job.id
    );
  } catch (error) {
    if (absolutePath) {
      await safelyDeleteFile(absolutePath);
    }

    if (await isCancelled(db, job.id)) {
      return;
    }

    await waitForMinimumProcessingTime(processingStartedAtMs);

    const message = error instanceof Error ? error.message : 'Failed to process export job';
    await markJobFailed(db, job.id, message);
    logger.error('[Exports] Failed to process export job', {
      exportId: job.id,
      organizationId: job.organizationId,
      message,
    });

    await broadcastDataInvalidationToOrganization(
      job.organizationId,
      'exports',
      'updated',
      job.id
    );
  }
};

export const processNextExportJob = async (db: Database): Promise<boolean> => {
  const job = await claimNextExportJob(db);
  if (!job) {
    return false;
  }

  await processClaimedExportJob(db, job);
  return true;
};
