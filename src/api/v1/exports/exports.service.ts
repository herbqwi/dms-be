import { and, count, desc, eq, inArray, type SQL } from 'drizzle-orm';

import { env } from '../../../config/env';
import type { Database } from '../../../db';
import { branch, exportJob, user } from '../../../db/schema';
import { ensureOrganizationAccess } from '../../../lib/access-control';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import type {
  CreateExportJobInput,
  ExportEntityType,
  ExportFileFormat,
  ExportJobQuery,
  ExportJobResponse,
} from './exports.schema';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

interface ExportJobWithRelations {
  exportJob: typeof exportJob.$inferSelect;
  branchName: string | null;
  createdByName: string | null;
}

export interface ExportDownloadInfo {
  absolutePath: string;
  fileName: string;
  format: ExportFileFormat;
}

const EXPORT_ROOT = path.resolve(env.EXPORTS_DIR);

export class ExportsService {
  constructor(private db: Database) {}

  async createExportJob(
    activeOrganizationId: string | null,
    userId: string | null,
    input: CreateExportJobInput
  ): Promise<ExportJobResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    if (input.branchId) {
      const existingBranch = await this.db.query.branch.findFirst({
        where: and(eq(branch.id, input.branchId), eq(branch.organizationId, organizationId)),
        columns: { id: true },
      });
      if (!existingBranch) {
        throw new NotFoundException('Branch not found');
      }
    }

    const [created] = await this.db
      .insert(exportJob)
      .values({
        organizationId,
        createdByUserId: userId,
        entityType: input.entityType,
        format: input.format,
        duration: input.duration,
        branchId: input.branchId ?? null,
        status: 'pending',
      })
      .returning();

    if (!created) {
      throw new BadRequestException('Failed to create export job');
    }

    return this.getExportJob(activeOrganizationId, created.id);
  }

  async getExportJobs(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: ExportJobQuery,
    allowedEntityTypes: ExportEntityType[]
  ): Promise<PaginatedResponse<ExportJobResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    if (allowedEntityTypes.length === 0) {
      return createPaginatedResponse([], 0, page, limit);
    }
    if (query.entityType && !allowedEntityTypes.includes(query.entityType)) {
      throw new ForbiddenException('You do not have access to this export type');
    }

    const offset = calculateOffset(page, limit);
    const conditions: SQL[] = [
      eq(exportJob.organizationId, organizationId),
      inArray(exportJob.entityType, allowedEntityTypes),
    ];

    if (query.status) {
      conditions.push(eq(exportJob.status, query.status));
    }
    if (query.entityType) {
      conditions.push(eq(exportJob.entityType, query.entityType));
    }

    const whereClause = and(...conditions);

    const [rows, totalResult] = await Promise.all([
      this.db
        .select({
          exportJob,
          branchName: branch.name,
          createdByName: user.name,
        })
        .from(exportJob)
        .leftJoin(branch, eq(exportJob.branchId, branch.id))
        .leftJoin(user, eq(exportJob.createdByUserId, user.id))
        .where(whereClause)
        .orderBy(desc(exportJob.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(exportJob).where(whereClause),
    ]);

    const serialized = rows.map((row) => this.serialize(row));
    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serialized, total, page, limit);
  }

  async getExportJob(
    activeOrganizationId: string | null,
    exportId: string
  ): Promise<ExportJobResponse> {
    const row = await this.getExportJobWithRelations(activeOrganizationId, exportId);
    return this.serialize(row);
  }

  async cancelExportJob(
    activeOrganizationId: string | null,
    exportId: string,
    userId: string | null
  ): Promise<ExportJobResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const row = await this.getExportJobWithRelations(activeOrganizationId, exportId);

    if (row.exportJob.createdByUserId !== userId) {
      throw new ForbiddenException('Only the user who started the export can cancel it');
    }

    if (!['pending', 'processing'].includes(row.exportJob.status)) {
      throw new BadRequestException('Only pending or processing export jobs can be cancelled');
    }

    await this.db
      .update(exportJob)
      .set({
        status: 'cancelled',
        finishedAt: new Date(),
        errorMessage:
          row.exportJob.status === 'processing' ? 'Cancellation requested by user.' : null,
      })
      .where(and(eq(exportJob.id, exportId), eq(exportJob.organizationId, organizationId)));

    return this.getExportJob(activeOrganizationId, exportId);
  }

  async getExportDownloadInfo(
    activeOrganizationId: string | null,
    exportId: string
  ): Promise<ExportDownloadInfo> {
    const row = await this.getExportJobWithRelations(activeOrganizationId, exportId);
    const job = row.exportJob;

    if (job.status !== 'completed') {
      throw new BadRequestException('Export is not completed yet');
    }
    if (!job.fileName || !job.fileRelativePath) {
      throw new NotFoundException('Export file not found');
    }

    const absolutePath = this.resolveExportAbsolutePath(job.fileRelativePath);
    if (!existsSync(absolutePath)) {
      throw new NotFoundException('Export file not found');
    }

    const stats = statSync(absolutePath);
    if (!stats.isFile()) {
      throw new NotFoundException('Export file not found');
    }

    return {
      absolutePath,
      fileName: job.fileName,
      format: job.format,
    };
  }

  private async getExportJobWithRelations(
    activeOrganizationId: string | null,
    exportId: string
  ): Promise<ExportJobWithRelations> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const row = await this.db
      .select({
        exportJob,
        branchName: branch.name,
        createdByName: user.name,
      })
      .from(exportJob)
      .leftJoin(branch, eq(exportJob.branchId, branch.id))
      .leftJoin(user, eq(exportJob.createdByUserId, user.id))
      .where(and(eq(exportJob.id, exportId), eq(exportJob.organizationId, organizationId)))
      .limit(1);

    const [result] = row;
    if (!result) {
      throw new NotFoundException('Export job not found');
    }
    return result;
  }

  private resolveExportAbsolutePath(relativePath: string): string {
    const absolutePath = path.resolve(EXPORT_ROOT, ...relativePath.split('/'));
    const normalizedRoot = EXPORT_ROOT.endsWith(path.sep)
      ? EXPORT_ROOT
      : `${EXPORT_ROOT}${path.sep}`;

    if (absolutePath !== EXPORT_ROOT && !absolutePath.startsWith(normalizedRoot)) {
      throw new ForbiddenException('Invalid export file path');
    }

    return absolutePath;
  }

  private serialize(row: ExportJobWithRelations): ExportJobResponse {
    return {
      ...row.exportJob,
      createdByName: row.createdByName ?? null,
      branchName: row.branchName ?? null,
    };
  }
}
