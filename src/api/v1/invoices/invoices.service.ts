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
  sum,
} from 'drizzle-orm';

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
  user,
} from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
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
      balance: sql`(${invoice.totalAmount} - ${invoice.paidAmount})`,
      status: invoice.status,
      patientName: patient.firstName,
      address: patient.address,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const [invoicesWithRelations, totalResult] = await Promise.all([
      this.db
        .select({
          invoice: invoice,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
            address: patient.address,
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
      const [allAppointments, durationResults] = await Promise.all([
        this.db
          .select({
            id: appointment.id,
            title: appointment.title,
            startTime: appointment.startTime,
            endTime: appointment.endTime,
            treatmentPlanId: appointment.treatmentPlanId,
            dentistName: user.name,
          })
          .from(appointment)
          .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
          .innerJoin(user, eq(dentist.userId, user.id))
          .where(inArray(appointment.treatmentPlanId, treatmentPlanIds))
          .orderBy(desc(appointment.startTime)),
        this.db
          .select({
            treatmentPlanId: appointment.treatmentPlanId,
            totalMinutes:
              sql<number>`COALESCE(SUM(EXTRACT(EPOCH FROM (${appointment.endTime} - ${appointment.startTime})) / 60), 0)::integer`.as(
                'total_minutes'
              ),
          })
          .from(appointment)
          .where(inArray(appointment.treatmentPlanId, treatmentPlanIds))
          .groupBy(appointment.treatmentPlanId),
      ]);

      for (const apt of allAppointments) {
        if (!apt.treatmentPlanId) continue;
        const existing = appointmentsMap.get(apt.treatmentPlanId) ?? [];
        existing.push({
          id: apt.id,
          title: apt.title,
          startTime: apt.startTime,
          endTime: apt.endTime,
          dentistName: apt.dentistName,
        });
        appointmentsMap.set(apt.treatmentPlanId, existing);
      }

      for (const dur of durationResults) {
        if (dur.treatmentPlanId) {
          durationMap.set(dur.treatmentPlanId, Number(dur.totalMinutes));
        }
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

    await this.db
      .update(invoice)
      .set({ status: 'cancelled', paidAmount: 0 })
      .where(eq(invoice.id, invoiceId));

    const invoiceResponse = await fetchInvoiceWithRelations(this.db, invoiceId, true);
    return { ...invoiceResponse, refundedAmount: 0 };
  }

  async deleteInvoice(activeOrganizationId: string | null, invoiceId: string): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { paidAmount: true },
    });

    if (!existingInvoice) {
      throw new BadRequestException('Invoice not found');
    }

    if (existingInvoice.paidAmount > 0) {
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

      await tx
        .update(invoice)
        .set({
          paidAmount: newPaidAmount,
          status: newStatus,
        })
        .where(eq(invoice.id, invoiceId));

      if (existingInvoice.treatmentPlanId) {
        await this.createPaymentDistributions(
          tx,
          insertedPayment.id,
          invoiceId,
          existingInvoice.treatmentPlanId,
          input.amount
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
    invoiceId: string,
    treatmentPlanId: string,
    paymentAmount: number
  ): Promise<void> {
    const procedures = await tx
      .select({
        id: treatmentProcedure.id,
        dentistId: treatmentProcedure.dentistId,
        cost: treatmentProcedure.cost,
        scheduledAt: treatmentProcedure.scheduledAt,
        stepOrder: treatmentProcedure.stepOrder,
      })
      .from(treatmentProcedure)
      .where(eq(treatmentProcedure.treatmentPlanId, treatmentPlanId))
      .orderBy(asc(treatmentProcedure.scheduledAt), asc(treatmentProcedure.stepOrder));

    if (procedures.length === 0) {
      return;
    }

    const existingPaymentIds = await tx
      .select({ id: payment.id })
      .from(payment)
      .where(eq(payment.invoiceId, invoiceId));

    const paymentIds = existingPaymentIds.map((p) => p.id).filter((id) => id !== paymentId);

    const procedurePaidAmounts: Map<string, number> = new Map();

    if (paymentIds.length > 0) {
      const existingDistributions = await tx
        .select({
          procedureId: paymentDistribution.procedureId,
          totalPaid: sum(paymentDistribution.amount),
        })
        .from(paymentDistribution)
        .where(inArray(paymentDistribution.paymentId, paymentIds))
        .groupBy(paymentDistribution.procedureId);

      for (const dist of existingDistributions) {
        if (dist.procedureId) {
          procedurePaidAmounts.set(dist.procedureId, Number(dist.totalPaid) || 0);
        }
      }
    }

    const dentistIds = [...new Set(procedures.map((p) => p.dentistId).filter(Boolean))] as string[];
    const dentistCommissions: Map<string, number> = new Map();

    if (dentistIds.length > 0) {
      const dentists = await tx
        .select({
          id: dentist.id,
          commissionRate: dentist.commissionRate,
        })
        .from(dentist)
        .where(inArray(dentist.id, dentistIds));

      for (const d of dentists) {
        dentistCommissions.set(d.id, d.commissionRate);
      }
    }

    let remainingPayment = paymentAmount;
    const distributions: {
      paymentId: string;
      dentistId: string;
      procedureId: string;
      amount: number;
      commissionRate: number;
      dentistShare: number;
      clinicShare: number;
    }[] = [];

    for (const procedure of procedures) {
      if (remainingPayment <= 0) break;
      if (!procedure.dentistId) continue;

      const procedureCost = procedure.cost;
      const alreadyPaid = procedurePaidAmounts.get(procedure.id) || 0;
      const remainingProcedureCost = procedureCost - alreadyPaid;

      if (remainingProcedureCost <= 0) continue;

      const amountForProcedure = Math.min(remainingPayment, remainingProcedureCost);
      remainingPayment -= amountForProcedure;

      const commissionRate = dentistCommissions.get(procedure.dentistId) ?? 0;
      const dentistShare = Math.round((amountForProcedure * commissionRate) / 100);
      const clinicShare = amountForProcedure - dentistShare;

      distributions.push({
        paymentId,
        dentistId: procedure.dentistId,
        procedureId: procedure.id,
        amount: amountForProcedure,
        commissionRate,
        dentistShare,
        clinicShare,
      });
    }

    if (distributions.length > 0) {
      await tx.insert(paymentDistribution).values(distributions);
    }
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
