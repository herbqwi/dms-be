import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  lt,
  max,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  dentist,
  invoice,
  member,
  patient,
  payment,
  paymentDistribution,
  toothTreatment,
  treatment,
  user,
  visit,
} from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import { toDecimalString } from '../../../lib/money';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  type InvoiceStatus as StatusType,
  validateInvoiceStatusTransition,
} from '../../../lib/status-transitions';
import {
  checkInvoiceAccess,
  checkPaymentAccess,
  computedPaidAmount,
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
  InvoiceTreatmentResponse,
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
          visitId: input.visitId || null,
          title: input.title,
          totalAmount: input.totalAmount,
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

    if (query.visitId) {
      conditions.push(eq(invoice.visitId, query.visitId));
    }

    if (query.status) {
      conditions.push(eq(invoice.status, query.status));
    }

    if (query.search) {
      const searchTerm = `%${query.search}%`;
      conditions.push(
        or(
          ilike(invoice.invoiceNumber, searchTerm),
          ilike(invoice.title, searchTerm),
          ilike(patient.firstName, searchTerm),
          ilike(patient.lastName, searchTerm)
        )!
      );
    }

    const whereClause = and(...conditions);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: invoice.createdAt,
      invoiceNumber: invoice.invoiceNumber,
      totalAmount: invoice.totalAmount,
      balance: sql`(${invoice.totalAmount} - paid_amount)`,
      status: invoice.status,
      patientName: patient.firstName,
      address: patient.address,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const [invoicesWithRelations, totalResult] = await Promise.all([
      this.db
        .select({
          invoice: invoice,
          paidAmount: computedPaidAmount,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
            address: patient.address,
          },
          visit: {
            id: visit.id,
            title: visit.title,
          },
        })
        .from(invoice)
        .innerJoin(patient, eq(invoice.patientId, patient.id))
        .leftJoin(visit, eq(invoice.visitId, visit.id))
        .where(whereClause)
        .orderBy(sortDir(orderByField))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(invoice)
        .innerJoin(patient, eq(invoice.patientId, patient.id))
        .where(whereClause),
    ]);

    const invoiceIds = invoicesWithRelations.map((row) => row.invoice.id);
    const visitIds = invoicesWithRelations
      .map((row) => row.invoice.visitId)
      .filter((id): id is string => id !== null);

    const paymentsMap: Map<string, PaymentResponse[]> = new Map();
    const appointmentsMap: Map<string, InvoiceAppointmentResponse[]> = new Map();
    const durationMap: Map<string, number> = new Map();
    const treatmentsMap: Map<string, InvoiceTreatmentResponse[]> = new Map();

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

    if (includeAppointments && visitIds.length > 0) {
      const [allAppointments, durationResults] = await Promise.all([
        this.db
          .select({
            id: appointment.id,
            title: appointment.title,
            startTime: appointment.startTime,
            endTime: appointment.endTime,
            visitId: appointment.visitId,
            dentistName: user.name,
          })
          .from(appointment)
          .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
          .innerJoin(member, eq(dentist.memberId, member.id))
          .innerJoin(user, eq(member.userId, user.id))
          .where(inArray(appointment.visitId, visitIds))
          .orderBy(desc(appointment.startTime)),
        this.db
          .select({
            visitId: appointment.visitId,
            totalMinutes:
              sql<number>`COALESCE(SUM(EXTRACT(EPOCH FROM (${appointment.endTime} - ${appointment.startTime})) / 60), 0)::integer`.as(
                'total_minutes'
              ),
          })
          .from(appointment)
          .where(inArray(appointment.visitId, visitIds))
          .groupBy(appointment.visitId),
      ]);

      for (const apt of allAppointments) {
        if (!apt.visitId) continue;
        const existing = appointmentsMap.get(apt.visitId) ?? [];
        existing.push({
          id: apt.id,
          title: apt.title,
          startTime: apt.startTime,
          endTime: apt.endTime,
          dentistName: apt.dentistName,
        });
        appointmentsMap.set(apt.visitId, existing);
      }

      for (const dur of durationResults) {
        if (dur.visitId) {
          durationMap.set(dur.visitId, Number(dur.totalMinutes));
        }
      }
    }

    if (visitIds.length > 0) {
      const allTreatments = await this.db
        .select({
          id: toothTreatment.id,
          visitId: toothTreatment.visitId,
          treatmentName: treatment.name,
          toothNumber: toothTreatment.toothNumber,
          priceOverride: toothTreatment.priceOverride,
          catalogPrice: treatment.price,
        })
        .from(toothTreatment)
        .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
        .where(inArray(toothTreatment.visitId, visitIds));

      for (const t of allTreatments) {
        const existing = treatmentsMap.get(t.visitId) ?? [];
        existing.push({
          id: t.id,
          treatmentName: t.treatmentName,
          toothNumber: t.toothNumber,
          effectivePrice: t.priceOverride ?? t.catalogPrice,
        });
        treatmentsMap.set(t.visitId, existing);
      }
    }

    const serializedInvoices = invoicesWithRelations.map((row) => {
      const vId = row.invoice.visitId;
      const paidAmount = toDecimalString(row.paidAmount);
      return {
        ...row.invoice,
        paidAmount,
        balance: toDecimalString(Number(row.invoice.totalAmount) - Number(paidAmount)),
        patient: row.patient,
        visit: row.visit,
        payments: includePayments ? (paymentsMap.get(row.invoice.id) ?? []) : undefined,
        appointments: includeAppointments && vId ? (appointmentsMap.get(vId) ?? []) : undefined,
        treatments: vId ? (treatmentsMap.get(vId) ?? []) : undefined,
        totalDurationMinutes: includeAppointments && vId ? (durationMap.get(vId) ?? 0) : undefined,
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

    if (input.status !== undefined) {
      const currentInvoice = await this.db.query.invoice.findFirst({
        where: (inv, { eq: eqOp }) => eqOp(inv.id, invoiceId),
        columns: { status: true },
      });
      if (currentInvoice) {
        validateInvoiceStatusTransition(
          currentInvoice.status as StatusType,
          input.status as StatusType
        );
      }
    }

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
  ): Promise<InvoiceResponse & { refundedAmount: string }> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true },
    });

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    if (existingInvoice.status === 'cancelled') {
      throw new BadRequestException('Invoice is already cancelled');
    }

    if (existingInvoice.status === 'paid') {
      throw new BadRequestException('Cannot cancel a paid invoice');
    }

    const existingPayments = await this.db.query.payment.findMany({
      where: (payments, { eq }) => eq(payments.invoiceId, invoiceId),
      columns: { id: true },
    });

    if (existingPayments.length > 0) {
      throw new BadRequestException(
        'Cannot cancel an invoice with payments. Delete the payments first.'
      );
    }

    await this.db.update(invoice).set({ status: 'cancelled' }).where(eq(invoice.id, invoiceId));

    const invoiceResponse = await fetchInvoiceWithRelations(this.db, invoiceId, true);
    return { ...invoiceResponse, refundedAmount: '0' };
  }

  async deleteInvoice(activeOrganizationId: string | null, invoiceId: string): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const [paymentCount] = await this.db
      .select({ count: count() })
      .from(payment)
      .where(eq(payment.invoiceId, invoiceId));

    if (paymentCount && paymentCount.count > 0) {
      throw new BadRequestException(
        'Cannot delete an invoice with payments. Delete the payments first.'
      );
    }

    await this.db.delete(invoice).where(eq(invoice.id, invoiceId));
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
      columns: { status: true, totalAmount: true, visitId: true },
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

    const [currentPaidResult] = await this.db
      .select({ total: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)` })
      .from(payment)
      .where(eq(payment.invoiceId, invoiceId));
    const currentPaidAmount = currentPaidResult?.total ?? '0';

    const totalAmountNum = Number(existingInvoice.totalAmount);
    const currentPaidNum = Number(currentPaidAmount);
    const inputAmountNum = Number(input.amount);
    const balanceNum = totalAmountNum - currentPaidNum;
    if (inputAmountNum > balanceNum) {
      throw new BadRequestException(`Payment amount exceeds invoice balance of ${balanceNum}`);
    }

    const newPaidNum = currentPaidNum + inputAmountNum;
    const newStatus: InvoiceStatus = newPaidNum >= totalAmountNum ? 'paid' : 'partial';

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

      await tx.update(invoice).set({ status: newStatus }).where(eq(invoice.id, invoiceId));

      if (existingInvoice.visitId) {
        await this.createPaymentDistributions(
          tx,
          insertedPayment.id,
          existingInvoice.visitId,
          toDecimalString(input.amount)
        );
      }

      return insertedPayment;
    });

    return {
      ...newPayment,
      paymentMethod: newPayment.paymentMethod || 'other',
    };
  }

  private async createPaymentDistributions(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    paymentId: string,
    visitId: string,
    paymentAmount: string
  ): Promise<void> {
    const visitRow = await tx
      .select({
        dentistId: visit.dentistId,
      })
      .from(visit)
      .where(eq(visit.id, visitId))
      .limit(1);

    const visitDentistId = visitRow[0]?.dentistId;
    if (!visitDentistId) return;

    const treatments = await tx
      .select({
        id: toothTreatment.id,
        effectivePrice:
          sql<string>`COALESCE(${toothTreatment.priceOverride}, ${treatment.price})`.as(
            'effective_price'
          ),
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .where(eq(toothTreatment.visitId, visitId))
      .orderBy(asc(toothTreatment.createdAt));

    if (treatments.length === 0) return;

    const [shareResult] = await tx
      .select({
        commissionRate: dentist.commissionRate,
        dentistShare: sql<string>`ROUND((${paymentAmount}::numeric * COALESCE(${dentist.commissionRate}, 0)::numeric) / 100, 2)`,
        clinicShare: sql<string>`ROUND(${paymentAmount}::numeric - ROUND((${paymentAmount}::numeric * COALESCE(${dentist.commissionRate}, 0)::numeric) / 100, 2), 2)`,
      })
      .from(dentist)
      .where(eq(dentist.id, visitDentistId))
      .limit(1);

    if (!shareResult) return;

    await tx.insert(paymentDistribution).values({
      paymentId,
      dentistId: visitDentistId,
      visitId,
      amount: paymentAmount,
      commissionRate: shareResult.commissionRate,
      dentistShare: shareResult.dentistShare,
      clinicShare: shareResult.clinicShare,
    });
  }

  async deletePayment(
    activeOrganizationId: string | null,
    invoiceId: string,
    paymentId: string
  ): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);
    await checkPaymentAccess(this.db, paymentId, invoiceId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { totalAmount: true },
    });

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    await this.db.transaction(async (tx) => {
      await tx.delete(payment).where(eq(payment.id, paymentId));

      const [paidResult] = await tx
        .select({ total: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)` })
        .from(payment)
        .where(eq(payment.invoiceId, invoiceId));
      const newPaidAmount = Number(paidResult?.total ?? '0');

      const newStatus: InvoiceStatus =
        newPaidAmount === 0
          ? 'pending'
          : newPaidAmount < Number(existingInvoice.totalAmount)
            ? 'partial'
            : 'paid';

      await tx.update(invoice).set({ status: newStatus }).where(eq(invoice.id, invoiceId));
    });
  }

  async markOverdueInvoices(organizationId?: string): Promise<{ updated: number }> {
    const now = new Date();
    const conditions = [
      inArray(invoice.status, ['pending', 'partial']),
      isNotNull(invoice.dueDate),
      lt(invoice.dueDate, now),
    ];

    if (organizationId) {
      conditions.push(eq(invoice.organizationId, organizationId));
    }

    const result = await this.db
      .update(invoice)
      .set({ status: 'overdue' })
      .where(and(...conditions))
      .returning({ id: invoice.id });

    return { updated: result.length };
  }
}
