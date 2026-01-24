import { and, asc, count, desc, eq, inArray, isNotNull, max, type SQL } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  dentist,
  invoice,
  patient,
  payment,
  paymentDistribution,
  treatmentPlan,
  treatmentProcedure,
} from '../../../db/schema';
import { isBillDeletable } from '../../../lib/deletion-helpers';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  checkInvoiceAccess,
  checkPaymentAccess,
  ensureOrganizationAccess,
  fetchInvoiceWithRelations,
  generateInvoiceNumber,
} from './invoices.helpers';
import type {
  CreateInvoiceInput,
  CreatePaymentInput,
  InvoiceAppointmentResponse,
  InvoiceQueryFilters,
  InvoiceResponse,
  InvoiceStatus,
  PaymentResponse,
  UpdateInvoiceInput,
} from './invoices.schema';

export class InvoicesService {
  constructor(private db: Database) {}

  async createInvoice(
    activeOrganizationId: string | null,
    input: CreateInvoiceInput
  ): Promise<InvoiceResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const invoiceNumber = generateInvoiceNumber(organizationId);

    const newInvoice = await this.db.transaction(async (tx) => {
      const [insertedInvoice] = await tx
        .insert(invoice)
        .values({
          invoiceNumber,
          patientId: input.patientId,
          treatmentPlanId: input.treatmentPlanId || null,
          title: input.title,
          totalAmount: input.totalAmount,
          paidAmount: 0,
          status: 'draft',
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          notes: input.notes || null,
          organizationId,
        })
        .returning();

      if (!insertedInvoice) {
        throw new BadRequestException('Failed to create invoice');
      }

      return insertedInvoice;
    });

    return fetchInvoiceWithRelations(this.db, newInvoice.id, true);
  }

  async getInvoices(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: InvoiceQueryFilters
  ): Promise<PaginatedResponse<InvoiceResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);
    const includeOptions = query.include?.split(',') ?? [];
    const includePayments = includeOptions.includes('payments');
    const includeAppointments = includeOptions.includes('appointments');

    const conditions: SQL[] = [eq(invoice.organizationId, organizationId)];

    if (query.patientId) {
      conditions.push(eq(invoice.patientId, query.patientId));
    }

    if (query.treatmentPlanId) {
      conditions.push(eq(invoice.treatmentPlanId, query.treatmentPlanId));
    }

    if (query.status) {
      conditions.push(eq(invoice.status, query.status));
    }

    if (query.dentistId) {
      conditions.push(eq(treatmentPlan.dentistId, query.dentistId));
    }

    const whereClause = and(...conditions);

    const [invoicesWithRelations, totalResult] = await Promise.all([
      this.db
        .select({
          invoice: invoice,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
          },
          treatmentPlan: {
            id: treatmentPlan.id,
            title: treatmentPlan.title,
          },
        })
        .from(invoice)
        .innerJoin(patient, eq(invoice.patientId, patient.id))
        .leftJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(whereClause)
        .orderBy(desc(invoice.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(invoice)
        .leftJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(whereClause),
    ]);

    const invoiceIds = invoicesWithRelations.map((row) => row.invoice.id);
    const treatmentPlanIds = invoicesWithRelations
      .map((row) => row.invoice.treatmentPlanId)
      .filter((id): id is string => id !== null);

    const paymentsMap: Map<string, PaymentResponse[]> = new Map();
    const appointmentsMap: Map<string, InvoiceAppointmentResponse[]> = new Map();
    const durationMap: Map<string, number> = new Map();

    if (includePayments && invoiceIds.length > 0) {
      const allPayments = await this.db.query.payment.findMany({
        where: (p, { inArray: inArrayOp }) => inArrayOp(p.invoiceId, invoiceIds),
        orderBy: (p, { desc }) => [desc(p.receivedAt)],
      });

      for (const p of allPayments) {
        const existing = paymentsMap.get(p.invoiceId) ?? [];
        existing.push({
          ...p,
          paymentMethod: p.paymentMethod || 'other',
        });
        paymentsMap.set(p.invoiceId, existing);
      }
    }

    if (includeAppointments && treatmentPlanIds.length > 0) {
      const allAppointments = await this.db
        .select({
          id: appointment.id,
          title: appointment.title,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          treatmentPlanId: appointment.treatmentPlanId,
        })
        .from(appointment)
        .where(inArray(appointment.treatmentPlanId, treatmentPlanIds))
        .orderBy(desc(appointment.startTime));

      for (const apt of allAppointments) {
        if (!apt.treatmentPlanId) continue;
        const existing = appointmentsMap.get(apt.treatmentPlanId) ?? [];
        existing.push({
          id: apt.id,
          title: apt.title,
          startTime: apt.startTime,
          endTime: apt.endTime,
        });
        appointmentsMap.set(apt.treatmentPlanId, existing);

        const durationMs = new Date(apt.endTime).getTime() - new Date(apt.startTime).getTime();
        const durationMinutes = Math.round(durationMs / (1000 * 60));
        const currentDuration = durationMap.get(apt.treatmentPlanId) ?? 0;
        durationMap.set(apt.treatmentPlanId, currentDuration + durationMinutes);
      }
    }

    const serializedInvoices = invoicesWithRelations.map((row) => {
      const treatmentPlanId = row.invoice.treatmentPlanId;
      return {
        ...row.invoice,
        balance: row.invoice.totalAmount - row.invoice.paidAmount,
        patient: row.patient,
        treatmentPlan: row.treatmentPlan,
        payments: includePayments ? (paymentsMap.get(row.invoice.id) ?? []) : undefined,
        appointments:
          includeAppointments && treatmentPlanId
            ? (appointmentsMap.get(treatmentPlanId) ?? [])
            : undefined,
        totalDurationMinutes:
          includeAppointments && treatmentPlanId
            ? (durationMap.get(treatmentPlanId) ?? 0)
            : undefined,
      };
    });

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedInvoices, total, page, limit);
  }

  async getInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);
    return fetchInvoiceWithRelations(this.db, invoiceId, true);
  }

  async updateInvoice(
    activeOrganizationId: string | null,
    invoiceId: string,
    input: UpdateInvoiceInput
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const updateData = pickDefinedFields(
      {
        title: input.title,
        totalAmount: input.totalAmount,
        dueDate:
          input.dueDate !== undefined
            ? input.dueDate
              ? new Date(input.dueDate)
              : null
            : undefined,
        status: input.status,
        notes: input.notes,
      },
      ['notes']
    );

    await this.db.update(invoice).set(updateData).where(eq(invoice.id, invoiceId));

    return fetchInvoiceWithRelations(this.db, invoiceId, true);
  }

  async issueInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const [updatedInvoice] = await this.db
      .update(invoice)
      .set({
        status: 'pending',
      })
      .where(and(eq(invoice.id, invoiceId), eq(invoice.status, 'draft')))
      .returning();

    if (!updatedInvoice) {
      throw new BadRequestException('Only draft invoices can be issued');
    }

    return fetchInvoiceWithRelations(this.db, invoiceId, true);
  }

  async cancelInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse & { refundedAmount: number }> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true, paidAmount: true },
    });

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    if (existingInvoice.status === 'cancelled') {
      throw new BadRequestException('Invoice is already cancelled');
    }

    const refundedAmount = existingInvoice.paidAmount;

    await this.db.transaction(async (tx) => {
      if (refundedAmount > 0) {
        await tx.delete(payment).where(eq(payment.invoiceId, invoiceId));
      }

      await tx
        .update(invoice)
        .set({ status: 'cancelled', paidAmount: 0 })
        .where(eq(invoice.id, invoiceId));
    });

    const invoiceResponse = await fetchInvoiceWithRelations(this.db, invoiceId, true);
    return { ...invoiceResponse, refundedAmount };
  }

  async addPayment(
    activeOrganizationId: string | null,
    invoiceId: string,
    input: CreatePaymentInput
  ): Promise<PaymentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true, totalAmount: true, paidAmount: true, treatmentPlanId: true },
    });

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    if (existingInvoice.status === 'cancelled') {
      throw new BadRequestException('Cannot add payment to a cancelled invoice');
    }

    if (existingInvoice.status === 'draft') {
      throw new BadRequestException(
        'Cannot add payment to a draft invoice. Issue the invoice first.'
      );
    }

    const balance = existingInvoice.totalAmount - existingInvoice.paidAmount;
    if (input.amount > balance) {
      throw new BadRequestException(`Payment amount exceeds invoice balance of ${balance}`);
    }

    const newPaidAmount = existingInvoice.paidAmount + input.amount;
    const newStatus: InvoiceStatus =
      newPaidAmount >= existingInvoice.totalAmount ? 'paid' : 'partial';

    const newPayment = await this.db.transaction(async (tx) => {
      const [maxResult] = await tx
        .select({ maxNumber: max(payment.paymentNumber) })
        .from(payment)
        .where(eq(payment.organizationId, organizationId));

      const nextPaymentNumber = (maxResult?.maxNumber ?? 0) + 1;

      const [insertedPayment] = await tx
        .insert(payment)
        .values({
          invoiceId,
          organizationId,
          paymentNumber: nextPaymentNumber,
          amount: input.amount,
          paymentMethod: input.paymentMethod,
          reference: input.reference || null,
          receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(),
          notes: input.notes || null,
        })
        .returning();

      if (!insertedPayment) {
        throw new BadRequestException('Failed to create payment');
      }

      if (existingInvoice.treatmentPlanId) {
        const procedures = await tx
          .select({
            id: treatmentProcedure.id,
            dentistId: treatmentProcedure.dentistId,
            cost: treatmentProcedure.cost,
            scheduledAt: treatmentProcedure.scheduledAt,
            stepOrder: treatmentProcedure.stepOrder,
          })
          .from(treatmentProcedure)
          .where(eq(treatmentProcedure.treatmentPlanId, existingInvoice.treatmentPlanId))
          .orderBy(asc(treatmentProcedure.scheduledAt), asc(treatmentProcedure.stepOrder));

        const treatmentPlanRecord = await tx.query.treatmentPlan.findFirst({
          where: eq(treatmentPlan.id, existingInvoice.treatmentPlanId),
          columns: { dentistId: true },
        });

        const dentistIds = [
          ...new Set(
            procedures
              .map((p) => p.dentistId)
              .filter((id): id is string => id !== null)
              .concat(treatmentPlanRecord?.dentistId ? [treatmentPlanRecord.dentistId] : [])
          ),
        ];

        const dentistRecords =
          dentistIds.length > 0
            ? await tx
                .select({ id: dentist.id, commissionRate: dentist.commissionRate })
                .from(dentist)
                .where(inArray(dentist.id, dentistIds))
            : [];
        const dentistCommissionMap = new Map(dentistRecords.map((d) => [d.id, d.commissionRate]));

        const existingPayments = await tx
          .select({ amount: payment.amount })
          .from(payment)
          .where(and(eq(payment.invoiceId, invoiceId), eq(payment.id, insertedPayment.id)));
        const previousPayments = await tx
          .select({ amount: payment.amount })
          .from(payment)
          .where(eq(payment.invoiceId, invoiceId));
        const totalPreviousPaid =
          previousPayments.reduce((sum, p) => sum + p.amount, 0) - insertedPayment.amount;

        let remainingPayment = input.amount;
        let cumulativeCost = 0;
        const distributions: {
          paymentId: string;
          dentistId: string;
          procedureId: string | null;
          amount: number;
          commissionRate: number;
          dentistShare: number;
          clinicShare: number;
        }[] = [];

        for (const proc of procedures) {
          if (remainingPayment <= 0) break;
          const procDentistId = proc.dentistId ?? treatmentPlanRecord?.dentistId;
          if (!procDentistId) continue;

          cumulativeCost += proc.cost;
          const paidForThisProcBefore = Math.min(proc.cost, Math.max(0, totalPreviousPaid - (cumulativeCost - proc.cost)));
          const unpaidForThisProc = proc.cost - paidForThisProcBefore;

          if (unpaidForThisProc <= 0) continue;

          const amountForThisProc = Math.min(remainingPayment, unpaidForThisProc);
          remainingPayment -= amountForThisProc;

          const commissionRate = dentistCommissionMap.get(procDentistId) ?? 100;
          const dentistShare = Math.round((amountForThisProc * commissionRate) / 100);
          const clinicShare = amountForThisProc - dentistShare;

          distributions.push({
            paymentId: insertedPayment.id,
            dentistId: procDentistId,
            procedureId: proc.id,
            amount: amountForThisProc,
            commissionRate,
            dentistShare,
            clinicShare,
          });
        }

        if (distributions.length > 0) {
          await tx.insert(paymentDistribution).values(distributions);
        }
      }

      await tx
        .update(invoice)
        .set({
          paidAmount: newPaidAmount,
          status: newStatus,
        })
        .where(eq(invoice.id, invoiceId));

      return insertedPayment;
    });

    return {
      ...newPayment,
      paymentMethod: newPayment.paymentMethod || 'other',
    };
  }

  async deletePayment(
    activeOrganizationId: string | null,
    invoiceId: string,
    paymentId: string
  ): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);
    await checkPaymentAccess(this.db, paymentId, invoiceId);

    const [existingPayment, existingInvoice] = await Promise.all([
      this.db.query.payment.findFirst({
        where: (payments, { eq }) => eq(payments.id, paymentId),
        columns: { amount: true },
      }),
      this.db.query.invoice.findFirst({
        where: (invoices, { eq }) => eq(invoices.id, invoiceId),
        columns: { paidAmount: true, totalAmount: true },
      }),
    ]);

    if (!existingPayment) {
      throw new BadRequestException('Payment not found');
    }

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    const newPaidAmount = existingInvoice.paidAmount - existingPayment.amount;
    const newStatus: InvoiceStatus =
      newPaidAmount === 0
        ? 'pending'
        : newPaidAmount < existingInvoice.totalAmount
          ? 'partial'
          : 'paid';

    await this.db.transaction(async (tx) => {
      await tx.delete(payment).where(eq(payment.id, paymentId));

      await tx
        .update(invoice)
        .set({
          paidAmount: newPaidAmount,
          status: newStatus,
        })
        .where(eq(invoice.id, invoiceId));
    });
  }

  async deleteInvoice(activeOrganizationId: string | null, invoiceId: string): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);
    const deletable = await isBillDeletable(this.db, invoiceId);
    if (!deletable) {
      throw new BadRequestException('Cannot delete invoice with payments. Refund all payments first.');
    }
    await this.db.delete(invoice).where(eq(invoice.id, invoiceId));
  }
}
