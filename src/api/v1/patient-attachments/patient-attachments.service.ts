import { and, count, eq } from 'drizzle-orm';

import { deleteFile, getFileUrl } from '../../../config/storage';
import type { Database } from '../../../db';
import { patientAttachment } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import {
  checkPatientAccess,
  checkPatientAttachmentAccess,
  ensureOrganizationAccess,
} from './patient-attachments.helpers';
import type {
  CreatePatientAttachmentInput,
  PatientAttachmentQueryFilters,
  PatientAttachmentResponse,
  UpdatePatientAttachmentInput,
} from './patient-attachments.schema';

export class PatientAttachmentsService {
  constructor(private db: Database) {}

  async createAttachment(
    activeOrganizationId: string | null,
    input: CreatePatientAttachmentInput
  ): Promise<PatientAttachmentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    await checkPatientAccess(this.db, input.patientId, activeOrganizationId);

    const [newAttachment] = await this.db
      .insert(patientAttachment)
      .values({
        patientId: input.patientId,
        organizationId,
        key: input.key,
        filename: input.filename,
        contentType: input.contentType,
        size: input.size,
        thumbnailKey: input.thumbnailKey || null,
        notes: input.notes || null,
      })
      .returning();

    if (!newAttachment) {
      throw new BadRequestException('Failed to create attachment');
    }

    return this.serializeAttachment(newAttachment);
  }

  async getAttachments(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: PatientAttachmentQueryFilters
  ): Promise<PaginatedResponse<PatientAttachmentResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    await checkPatientAccess(this.db, query.patientId, activeOrganizationId);

    const whereClause = and(
      eq(patientAttachment.organizationId, organizationId),
      eq(patientAttachment.patientId, query.patientId)
    );

    const [attachments, totalResult] = await Promise.all([
      this.db.query.patientAttachment.findMany({
        where: whereClause,
        limit,
        offset,
        orderBy: (a, { desc }) => [desc(a.createdAt)],
      }),
      this.db.select({ count: count() }).from(patientAttachment).where(whereClause),
    ]);

    const serializedAttachments = attachments.map((a) => this.serializeAttachment(a));
    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedAttachments, total, page, limit);
  }

  async getAttachment(
    activeOrganizationId: string | null,
    attachmentId: string
  ): Promise<PatientAttachmentResponse> {
    await checkPatientAttachmentAccess(this.db, attachmentId, activeOrganizationId);

    const attachment = await this.db.query.patientAttachment.findFirst({
      where: (a, { eq }) => eq(a.id, attachmentId),
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    return this.serializeAttachment(attachment);
  }

  async updateAttachment(
    activeOrganizationId: string | null,
    attachmentId: string,
    input: UpdatePatientAttachmentInput
  ): Promise<PatientAttachmentResponse> {
    await checkPatientAttachmentAccess(this.db, attachmentId, activeOrganizationId);

    const [updatedAttachment] = await this.db
      .update(patientAttachment)
      .set({
        notes: input.notes !== undefined ? input.notes : undefined,
      })
      .where(eq(patientAttachment.id, attachmentId))
      .returning();

    if (!updatedAttachment) {
      throw new BadRequestException('Failed to update attachment');
    }

    return this.serializeAttachment(updatedAttachment);
  }

  async deleteAttachment(
    activeOrganizationId: string | null,
    attachmentId: string
  ): Promise<void> {
    await checkPatientAttachmentAccess(this.db, attachmentId, activeOrganizationId);

    const attachment = await this.db.query.patientAttachment.findFirst({
      where: (a, { eq }) => eq(a.id, attachmentId),
      columns: { key: true, thumbnailKey: true },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    await this.db.delete(patientAttachment).where(eq(patientAttachment.id, attachmentId));

    try {
      await deleteFile(attachment.key);
      if (attachment.thumbnailKey) {
        await deleteFile(attachment.thumbnailKey);
      }
    } catch {
      // Log but don't fail if S3 delete fails
    }
  }

  private serializeAttachment(
    a: typeof patientAttachment.$inferSelect
  ): PatientAttachmentResponse {
    return {
      ...a,
      url: getFileUrl(a.key),
      thumbnailUrl: a.thumbnailKey ? getFileUrl(a.thumbnailKey) : null,
    };
  }
}
