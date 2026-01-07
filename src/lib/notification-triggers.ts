import { count, eq } from 'drizzle-orm';

import { NotificationsService } from '../api/v1/notifications/notifications.service';
import type { Database } from '../db';
import { dentist, patient } from '../db/schema';
import { sseManager } from './sse-manager';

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

interface AppointmentNotificationData {
  appointmentId: string;
  patientFirstName: string;
  patientLastName: string;
  assignedByUserName: string;
}

export async function triggerInvoiceCreatedNotification(
  db: Database,
  userId: string,
  organizationId: string,
  data: InvoiceNotificationData
): Promise<void> {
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

  sseManager.broadcast(userId, organizationId, notification);
}

export async function triggerPaymentReceivedNotification(
  db: Database,
  userId: string,
  organizationId: string,
  data: PaymentNotificationData
): Promise<void> {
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

  sseManager.broadcast(userId, organizationId, notification);
}

export async function triggerFirstPatientNotification(
  db: Database,
  userId: string,
  organizationId: string
): Promise<void> {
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

  sseManager.broadcast(userId, organizationId, notification);
}

export async function triggerAppointmentAssignedNotification(
  db: Database,
  creatorUserId: string,
  organizationId: string,
  dentistId: string,
  data: AppointmentNotificationData
): Promise<void> {
  const dentistRecord = await db.query.dentist.findFirst({
    where: eq(dentist.id, dentistId),
    columns: { userId: true },
  });

  if (!dentistRecord) {
    return;
  }

  if (dentistRecord.userId === creatorUserId) {
    return;
  }

  const service = new NotificationsService(db);

  const notification = await service.createNotification({
    userId: dentistRecord.userId,
    organizationId,
    type: 'appointment_assigned',
    titleKey: 'notifications.types.appointmentAssigned.title',
    descriptionKey: 'notifications.types.appointmentAssigned.description',
    metadata: {
      appointmentId: data.appointmentId,
      patientName: `${data.patientFirstName} ${data.patientLastName}`,
      assignedBy: data.assignedByUserName,
    },
  });

  sseManager.broadcast(dentistRecord.userId, organizationId, notification);
}
