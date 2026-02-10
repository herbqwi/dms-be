import { count, eq } from 'drizzle-orm';

import { NotificationsService } from '../api/v1/notifications/notifications.service';
import { logger } from '../config/logger';
import type { Database } from '../db';
import { dentist, member, patient } from '../db/schema';
import { broadcastNotification, broadcastPermissionChanged } from './sse';

interface InvoiceNotificationData {
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientFirstName: string;
  patientLastName: string;
}

interface PaymentNotificationData {
  paymentId: string;
  amount: number;
  invoiceId: string;
  invoiceNumber: string;
}

interface VisitNotificationData {
  visitId: string;
  patientFirstName: string;
  patientLastName: string;
  assignedByUserName: string;
}

interface ExportReadyNotificationData {
  exportId: string;
  entityType: 'payments' | 'invoices';
  format: 'csv' | 'xlsx';
  fileName: string;
  rowCount: number;
}

export async function triggerInvoiceCreatedNotification(
  db: Database,
  userId: string,
  organizationId: string,
  data: InvoiceNotificationData
): Promise<void> {
  try {
    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId,
      organizationId,
      type: 'invoice_created',
      titleKey: 'notifications.types.invoiceCreated.title',
      descriptionKey: 'notifications.types.invoiceCreated.description',
      metadata: {
        invoiceId: data.invoiceId,
        invoiceNumber: data.invoiceNumber,
        patientId: data.patientId,
        patientName: `${data.patientFirstName} ${data.patientLastName}`,
      },
    });

    await broadcastNotification(userId, organizationId, notification);
  } catch (error) {
    logger.error('[Notification] Failed to trigger invoice_created notification', {
      userId,
      organizationId,
      invoiceId: data.invoiceId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerPaymentReceivedNotification(
  db: Database,
  userId: string,
  organizationId: string,
  data: PaymentNotificationData
): Promise<void> {
  try {
    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId,
      organizationId,
      type: 'payment_received',
      titleKey: 'notifications.types.paymentReceived.title',
      descriptionKey: 'notifications.types.paymentReceived.description',
      metadata: {
        paymentId: data.paymentId,
        amount: data.amount,
        invoiceId: data.invoiceId,
        invoiceNumber: data.invoiceNumber,
      },
    });

    await broadcastNotification(userId, organizationId, notification);
  } catch (error) {
    logger.error('[Notification] Failed to trigger payment_received notification', {
      userId,
      organizationId,
      paymentId: data.paymentId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerFirstPatientNotification(
  db: Database,
  userId: string,
  organizationId: string
): Promise<void> {
  try {
    const [result] = await db
      .select({ count: count() })
      .from(patient)
      .where(eq(patient.organizationId, organizationId));

    if (result?.count !== 1) {
      return;
    }

    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId,
      organizationId,
      type: 'first_patient',
      titleKey: 'notifications.types.firstPatient.title',
      descriptionKey: 'notifications.types.firstPatient.description',
      metadata: {},
    });

    await broadcastNotification(userId, organizationId, notification);
  } catch (error) {
    logger.error('[Notification] Failed to trigger first_patient notification', {
      userId,
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerVisitAssignedNotification(
  db: Database,
  creatorUserId: string,
  organizationId: string,
  dentistId: string,
  data: VisitNotificationData
): Promise<void> {
  try {
    const [dentistWithMember] = await db
      .select({ memberId: dentist.memberId, userId: member.userId })
      .from(dentist)
      .innerJoin(member, eq(dentist.memberId, member.id))
      .where(eq(dentist.id, dentistId))
      .limit(1);

    if (!dentistWithMember) {
      return;
    }

    if (dentistWithMember.userId === creatorUserId) {
      return;
    }

    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId: dentistWithMember.userId,
      organizationId,
      type: 'visit_assigned',
      titleKey: 'notifications.types.visitAssigned.title',
      descriptionKey: 'notifications.types.visitAssigned.description',
      metadata: {
        visitId: data.visitId,
        patientName: `${data.patientFirstName} ${data.patientLastName}`,
        assignedBy: data.assignedByUserName,
      },
    });

    await broadcastNotification(dentistWithMember.userId, organizationId, notification);
  } catch (error) {
    logger.error('[Notification] Failed to trigger visit_assigned notification', {
      creatorUserId,
      organizationId,
      dentistId,
      visitId: data.visitId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerPermissionChangedNotification(
  db: Database,
  memberId: string,
  organizationId: string
): Promise<void> {
  try {
    const memberRecord = await db.query.member.findFirst({
      where: eq(member.id, memberId),
      columns: { userId: true },
    });

    if (!memberRecord) {
      logger.warn('[Notification] Member not found for permission_changed notification', {
        memberId,
        organizationId,
      });
      return;
    }

    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId: memberRecord.userId,
      organizationId,
      type: 'permission_changed',
      titleKey: 'notifications.types.permissionChanged.title',
      descriptionKey: 'notifications.types.permissionChanged.description',
      metadata: {},
    });

    await Promise.all([
      broadcastNotification(memberRecord.userId, organizationId, notification),
      broadcastPermissionChanged(memberRecord.userId, organizationId),
    ]);
  } catch (error) {
    logger.error('[Notification] Failed to trigger permission_changed notification', {
      memberId,
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerPermissionChangedNotificationByUserId(
  db: Database,
  userId: string,
  organizationId: string
): Promise<void> {
  try {
    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId,
      organizationId,
      type: 'permission_changed',
      titleKey: 'notifications.types.permissionChanged.title',
      descriptionKey: 'notifications.types.permissionChanged.description',
      metadata: {},
    });

    await Promise.all([
      broadcastNotification(userId, organizationId, notification),
      broadcastPermissionChanged(userId, organizationId),
    ]);
  } catch (error) {
    logger.error('[Notification] Failed to trigger permission_changed notification', {
      userId,
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function triggerExportReadyNotification(
  db: Database,
  userId: string,
  organizationId: string,
  data: ExportReadyNotificationData
): Promise<void> {
  try {
    const service = new NotificationsService(db);

    const notification = await service.createNotification({
      userId,
      organizationId,
      type: 'export_ready',
      titleKey: 'notifications.types.exportReady.title',
      descriptionKey: 'notifications.types.exportReady.description',
      metadata: {
        exportId: data.exportId,
        entityType: data.entityType,
        format: data.format,
        fileName: data.fileName,
        rowCount: data.rowCount,
      },
    });

    await broadcastNotification(userId, organizationId, notification);
  } catch (error) {
    logger.error('[Notification] Failed to trigger export_ready notification', {
      userId,
      organizationId,
      exportId: data.exportId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
