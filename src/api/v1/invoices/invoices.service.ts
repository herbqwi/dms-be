import { and, count, eq, type SQL } from 'drizzle-orm';

import type { Database } from '../../../db';
import { invoice, patient, payment, treatmentPlan } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { toUTC } from '../../../lib/timestamps';
import { getCurrentUTC } from '../../../lib/timestamps';
import {
  checkInvoiceAccess,
  checkPaymentAccess,
  ensureOrganizationAccess,
  generateInvoiceNumber,
} from './invoices.helpers';
import type {
  CreateInvoiceInput,
  CreatePaymentInput,
  InvoiceResponse,
  InvoiceStatus,
  PaymentResponse,
  UpdateInvoiceInput,
} from './invoices.schema';

interface InvoiceQuery {
  patientId?: string;
  treatmentPlanId?: string;
  status?: InvoiceStatus;
}

export class InvoicesService {
  constructor(private db: Database) {}

  async createInvoice(
    activeOrganizationId: string | null,
    input: CreateInvoiceInput
  ): Promise<InvoiceResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const invoiceNumber = generateInvoiceNumber(organizationId);

    const [newInvoice] = await this.db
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

    return this.getInvoice(activeOrganizationId, newInvoice!.id);
  }

  async getInvoices(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: InvoiceQuery
  ): Promise<PaginatedResponse<Omit<InvoiceResponse, 'payments'>>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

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

    const whereClause = and(...conditions);

    const invoicesWithRelations = await this.db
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
      .orderBy(invoice.createdAt)
      .limit(limit)
      .offset(offset);

    const [totalResult] = await this.db.select({ count: count() }).from(invoice).where(whereClause);

    const serializedInvoices = invoicesWithRelations.map((row) => ({
      ...serializeModel(row.invoice),
      dueDate: row.invoice.dueDate ? toUTC(row.invoice.dueDate) : null,
      balance: row.invoice.totalAmount - row.invoice.paidAmount,
      patient: row.patient,
      treatmentPlan: row.treatmentPlan,
    }));

    const total = totalResult?.count ?? 0;

    return createPaginatedResponse(serializedInvoices, total, page, limit);
  }

  async getInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const result = await this.db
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
      .where(eq(invoice.id, invoiceId))
      .limit(1);

    const row = result[0]!;

    const payments = await this.db.query.payment.findMany({
      where: (p, { eq }) => eq(p.invoiceId, invoiceId),
      orderBy: (p, { desc }) => [desc(p.receivedAt)],
    });

    return {
      ...serializeModel(row.invoice),
      dueDate: row.invoice.dueDate ? toUTC(row.invoice.dueDate) : null,
      balance: row.invoice.totalAmount - row.invoice.paidAmount,
      patient: row.patient,
      treatmentPlan: row.treatmentPlan,
      payments: payments.map((p) => ({
        ...serializeModel(p),
        paymentMethod: p.paymentMethod || 'other',
        receivedAt: toUTC(p.receivedAt),
      })),
    };
  }

  async updateInvoice(
    activeOrganizationId: string | null,
    invoiceId: string,
    input: UpdateInvoiceInput
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    await this.db
      .update(invoice)
      .set({
        ...(input.title !== undefined && { title: input.title }),
        ...(input.totalAmount !== undefined && { totalAmount: input.totalAmount }),
        ...(input.dueDate !== undefined && {
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
      })
      .where(eq(invoice.id, invoiceId));

    return this.getInvoice(activeOrganizationId, invoiceId);
  }

  async issueInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true },
    });

    if (existingInvoice!.status !== 'draft') {
      throw new BadRequestException('Only draft invoices can be issued');
    }

    await this.db
      .update(invoice)
      .set({
        status: 'pending',
      })
      .where(eq(invoice.id, invoiceId));

    return this.getInvoice(activeOrganizationId, invoiceId);
  }

  async cancelInvoice(
    activeOrganizationId: string | null,
    invoiceId: string
  ): Promise<InvoiceResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true, paidAmount: true },
    });

    if (existingInvoice!.status === 'paid') {
      throw new BadRequestException('Paid invoices cannot be cancelled');
    }

    if (existingInvoice!.paidAmount > 0) {
      throw new BadRequestException(
        'Invoices with payments cannot be cancelled. Refund payments first.'
      );
    }

    await this.db.update(invoice).set({ status: 'cancelled' }).where(eq(invoice.id, invoiceId));

    return this.getInvoice(activeOrganizationId, invoiceId);
  }

  async addPayment(
    activeOrganizationId: string | null,
    invoiceId: string,
    input: CreatePaymentInput
  ): Promise<PaymentResponse> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { status: true, totalAmount: true, paidAmount: true },
    });

    if (existingInvoice!.status === 'cancelled') {
      throw new BadRequestException('Cannot add payment to a cancelled invoice');
    }

    if (existingInvoice!.status === 'draft') {
      throw new BadRequestException(
        'Cannot add payment to a draft invoice. Issue the invoice first.'
      );
    }

    const balance = existingInvoice!.totalAmount - existingInvoice!.paidAmount;
    if (input.amount > balance) {
      throw new BadRequestException(`Payment amount exceeds invoice balance of ${balance}`);
    }

    const newPaidAmount = existingInvoice!.paidAmount + input.amount;
    const newStatus: InvoiceStatus =
      newPaidAmount >= existingInvoice!.totalAmount ? 'paid' : 'partial';

    const [newPayment] = await this.db
      .insert(payment)
      .values({
        invoiceId,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        reference: input.reference || null,
        receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(getCurrentUTC()),
        notes: input.notes || null,
      })
      .returning();

    await this.db
      .update(invoice)
      .set({
        paidAmount: newPaidAmount,
        status: newStatus,
      })
      .where(eq(invoice.id, invoiceId));

    return {
      ...serializeModel(newPayment!),
      paymentMethod: newPayment!.paymentMethod || 'other',
      receivedAt: toUTC(newPayment!.receivedAt),
    };
  }

  async deletePayment(
    activeOrganizationId: string | null,
    invoiceId: string,
    paymentId: string
  ): Promise<void> {
    await checkInvoiceAccess(this.db, invoiceId, activeOrganizationId);
    await checkPaymentAccess(this.db, paymentId, invoiceId);

    const existingPayment = await this.db.query.payment.findFirst({
      where: (payments, { eq }) => eq(payments.id, paymentId),
      columns: { amount: true },
    });

    const existingInvoice = await this.db.query.invoice.findFirst({
      where: (invoices, { eq }) => eq(invoices.id, invoiceId),
      columns: { paidAmount: true, totalAmount: true },
    });

    const newPaidAmount = existingInvoice!.paidAmount - existingPayment!.amount;
    const newStatus: InvoiceStatus =
      newPaidAmount === 0
        ? 'pending'
        : newPaidAmount < existingInvoice!.totalAmount
          ? 'partial'
          : 'paid';

    await this.db.delete(payment).where(eq(payment.id, paymentId));

    await this.db
      .update(invoice)
      .set({
        paidAmount: newPaidAmount,
        status: newStatus,
      })
      .where(eq(invoice.id, invoiceId));
  }
}
