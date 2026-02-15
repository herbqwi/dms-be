import {
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from 'date-fns';
import { and, count, eq, ilike, or, sql } from 'drizzle-orm';

import { CURRENCY } from '../../../config/constants';
import type { Database } from '../../../db';
import { invoice, patient, payment } from '../../../db/schema';
import { toDecimalString } from '../../../lib/money';
import { subscription, user } from '../../../db/schema/auth.schema';
import { member, organization } from '../../../db/schema/organization.schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import type {
  ChangeSubscriptionRequest,
  ChangeSubscriptionResponse,
  ClinicItem,
  ClinicsListResponse,
  ClinicsQuery,
  PaymentItem,
  PaymentsListResponse,
  PaymentsQuery,
  SuperAdminStatsResponse,
  ToggleSuperAdminResponse,
  UserChartPeriod,
  UserChartResponse,
  UserItem,
  UsersListResponse,
  UsersQuery,
} from './super-admin.schema';

export class SuperAdminService {
  constructor(private db: Database) {}

  async getStats(): Promise<SuperAdminStatsResponse> {
    const [result] = await this.db.execute<{
      total_users: number;
      free_trial_users: number;
      total_patients: number;
      total_cash: string;
    }>(sql`
      SELECT
        (SELECT COUNT(*)::integer FROM ${user}) AS total_users,
        (SELECT COUNT(*)::integer FROM ${subscription}
          WHERE ${subscription.status} = 'trialing' AND ${subscription.trialEnd} > NOW()
        ) AS free_trial_users,
        (SELECT COUNT(*)::integer FROM ${patient}) AS total_patients,
        COALESCE((SELECT SUM(
          CASE WHEN o.currency = 'USD'
            THEN ${payment.amount} * ${CURRENCY.ADMIN_FIXED_FX.USD_TO_ILS}::numeric(30,12)
            ELSE ${payment.amount}
          END
        )::numeric(30,12) FROM ${payment}
          INNER JOIN ${invoice} i ON i.id = ${payment.invoiceId}
          INNER JOIN ${organization} o ON o.id = i.organization_id
          WHERE i.status != 'cancelled'
        ), 0) AS total_cash
    `);

    return {
      totalUsers: Number(result?.total_users ?? 0),
      freeTrialUsers: Number(result?.free_trial_users ?? 0),
      totalPatients: Number(result?.total_patients ?? 0),
      totalCashManaged: toDecimalString(result?.total_cash),
    };
  }

  async getUserChart(period: UserChartPeriod): Promise<UserChartResponse> {
    const periodsCount = 12;
    const now = new Date();
    const periods: { start: Date; end: Date; label: string }[] = [];

    if (period === 'weekly') {
      for (let i = periodsCount - 1; i >= 0; i--) {
        const weekStart = startOfWeek(subWeeks(now, i), { weekStartsOn: 0 });
        const weekEnd = endOfWeek(subWeeks(now, i), { weekStartsOn: 0 });
        periods.push({
          start: weekStart,
          end: weekEnd,
          label: format(weekStart, 'MMM d'),
        });
      }
    } else {
      for (let i = periodsCount - 1; i >= 0; i--) {
        const monthStart = startOfMonth(subMonths(now, i));
        const monthEnd = endOfMonth(subMonths(now, i));
        periods.push({
          start: monthStart,
          end: monthEnd,
          label: format(monthStart, 'MMM yyyy'),
        });
      }
    }

    const startDate = periods[0]?.start;
    const endDate = periods[periods.length - 1]?.end;
    if (!startDate || !endDate) {
      return { data: [], total: 0 };
    }

    const truncExpr = period === 'weekly' ? 'week' : 'month';

    const groupedUsers = await this.db
      .select({
        periodStart: sql<string>`DATE_TRUNC(${truncExpr}, ${user.createdAt})`.as('period_start'),
        count: count(),
      })
      .from(user)
      .where(
        and(
          sql`${user.createdAt} >= ${startDate}`,
          sql`${user.createdAt} <= ${addDays(endDate, 1)}`
        )
      )
      .groupBy(sql`DATE_TRUNC(${truncExpr}, ${user.createdAt})`);

    const countMap = new Map(groupedUsers.map((r) => [new Date(r.periodStart).getTime(), r.count]));

    let total = 0;
    const data = periods.map((p) => {
      const key =
        period === 'weekly'
          ? startOfWeek(p.start, { weekStartsOn: 0 }).getTime()
          : startOfMonth(p.start).getTime();
      const periodCount = countMap.get(key) ?? 0;
      total += periodCount;
      return {
        periodStart: format(p.start, 'yyyy-MM-dd'),
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        count: periodCount,
      };
    });

    return { data, total };
  }

  async getUsers(query: UsersQuery): Promise<UsersListResponse> {
    const { page, limit, search } = query;
    const offset = (page - 1) * limit;

    const whereConditions = search
      ? or(ilike(user.name, `%${search}%`), ilike(user.email, `%${search}%`))
      : undefined;

    const clinicsCountSq = this.db
      .select({
        userId: member.userId,
        clinicsCount: count().as('clinics_count'),
      })
      .from(member)
      .groupBy(member.userId)
      .as('clinics_count_sq');

    const [usersResult, totalResult] = await Promise.all([
      this.db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          isSuperAdmin: user.isSuperAdmin,
          emailVerified: user.emailVerified,
          createdAt: user.createdAt,
          clinicsCount: clinicsCountSq.clinicsCount,
        })
        .from(user)
        .leftJoin(clinicsCountSq, eq(clinicsCountSq.userId, user.id))
        .where(whereConditions)
        .orderBy(sql`${user.createdAt} DESC`)
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(user).where(whereConditions),
    ]);

    const total = totalResult[0]?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    const data: UserItem[] = usersResult.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      image: u.image,
      isSuperAdmin: u.isSuperAdmin,
      emailVerified: u.emailVerified,
      clinicsCount: Number(u.clinicsCount ?? 0),
      createdAt: format(u.createdAt, 'yyyy-MM-dd'),
    }));

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async deleteUser(userId: string): Promise<void> {
    const existingUser = await this.db.query.user.findFirst({
      where: eq(user.id, userId),
    });

    if (!existingUser) {
      throw new NotFoundException('User not found');
    }

    await this.db.delete(user).where(eq(user.id, userId));
  }

  async toggleSuperAdmin(userId: string, currentUserId: string): Promise<ToggleSuperAdminResponse> {
    if (userId === currentUserId) {
      throw new BadRequestException('Cannot toggle your own super admin status');
    }

    const existingUser = await this.db.query.user.findFirst({
      where: eq(user.id, userId),
    });

    if (!existingUser) {
      throw new NotFoundException('User not found');
    }

    const newStatus = !existingUser.isSuperAdmin;

    await this.db.update(user).set({ isSuperAdmin: newStatus }).where(eq(user.id, userId));

    return {
      id: userId,
      isSuperAdmin: newStatus,
    };
  }

  async getClinics(query: ClinicsQuery): Promise<ClinicsListResponse> {
    const { page, limit, search } = query;
    const offset = (page - 1) * limit;

    const whereConditions = search
      ? or(ilike(organization.name, `%${search}%`), ilike(organization.slug, `%${search}%`))
      : undefined;

    const ownerSq = this.db
      .select({
        organizationId: member.organizationId,
        ownerName: user.name,
        ownerEmail: user.email,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.role, 'owner'))
      .as('owner_sq');

    const membersSq = this.db
      .select({
        organizationId: member.organizationId,
        membersCount: count().as('members_count'),
      })
      .from(member)
      .groupBy(member.organizationId)
      .as('members_sq');

    const patientsSq = this.db
      .select({
        organizationId: patient.organizationId,
        patientsCount: count().as('patients_count'),
      })
      .from(patient)
      .groupBy(patient.organizationId)
      .as('patients_sq');

    const [clinicsResult, totalResult] = await Promise.all([
      this.db
        .select({
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          logo: organization.logo,
          createdAt: organization.createdAt,
          ownerName: ownerSq.ownerName,
          ownerEmail: ownerSq.ownerEmail,
          subscriptionPlan: subscription.plan,
          subscriptionStatus: subscription.status,
          membersCount: membersSq.membersCount,
          patientsCount: patientsSq.patientsCount,
        })
        .from(organization)
        .leftJoin(ownerSq, eq(ownerSq.organizationId, organization.id))
        .leftJoin(subscription, eq(subscription.referenceId, organization.id))
        .leftJoin(membersSq, eq(membersSq.organizationId, organization.id))
        .leftJoin(patientsSq, eq(patientsSq.organizationId, organization.id))
        .where(whereConditions)
        .orderBy(sql`${organization.createdAt} DESC`)
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(organization).where(whereConditions),
    ]);

    const total = totalResult[0]?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    const data: ClinicItem[] = clinicsResult.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      logo: c.logo,
      ownerName: c.ownerName ?? 'Unknown',
      ownerEmail: c.ownerEmail ?? '',
      subscriptionPlan: c.subscriptionPlan ?? null,
      subscriptionStatus: c.subscriptionStatus ?? null,
      membersCount: Number(c.membersCount ?? 0),
      patientsCount: Number(c.patientsCount ?? 0),
      createdAt: format(c.createdAt, 'yyyy-MM-dd'),
    }));

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async changeSubscription(
    clinicId: string,
    input: ChangeSubscriptionRequest
  ): Promise<ChangeSubscriptionResponse> {
    const existingClinic = await this.db.query.organization.findFirst({
      where: eq(organization.id, clinicId),
    });

    if (!existingClinic) {
      throw new NotFoundException('Clinic not found');
    }

    const existingSubscription = await this.db.query.subscription.findFirst({
      where: eq(subscription.referenceId, clinicId),
    });

    if (existingSubscription) {
      await this.db
        .update(subscription)
        .set({
          plan: input.plan,
          ...(input.status && { status: input.status }),
          updatedAt: new Date(),
        })
        .where(eq(subscription.referenceId, clinicId));

      return {
        id: existingSubscription.id,
        plan: input.plan,
        status: input.status ?? existingSubscription.status,
      };
    } else {
      const newId = crypto.randomUUID();
      await this.db.insert(subscription).values({
        id: newId,
        referenceId: clinicId,
        plan: input.plan,
        status: input.status ?? 'active',
      });

      return {
        id: newId,
        plan: input.plan,
        status: input.status ?? 'active',
      };
    }
  }

  async getPayments(query: PaymentsQuery): Promise<PaymentsListResponse> {
    const { page, limit, clinicId, search } = query;
    const offset = (page - 1) * limit;

    const baseConditions = clinicId ? eq(invoice.organizationId, clinicId) : undefined;

    const searchConditions = search
      ? or(ilike(payment.paymentNumber, `%${search}%`), ilike(payment.reference, `%${search}%`))
      : undefined;

    const whereConditions =
      baseConditions && searchConditions
        ? and(baseConditions, searchConditions)
        : baseConditions || searchConditions;

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .where(whereConditions);

    const total = totalResult?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    const paymentsResult = await this.db
      .select({
        id: payment.id,
        paymentNumber: payment.paymentNumber,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        reference: payment.reference,
        receivedAt: payment.receivedAt,
        invoiceId: payment.invoiceId,
        invoiceNumber: invoice.invoiceNumber,
        organizationId: invoice.organizationId,
        clinicName: organization.name,
        patientName: sql<string>`TRIM(CONCAT(${patient.firstName}, ' ', ${patient.lastName}))`.as(
          'patient_name'
        ),
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .leftJoin(organization, eq(invoice.organizationId, organization.id))
      .leftJoin(patient, eq(invoice.patientId, patient.id))
      .where(whereConditions)
      .orderBy(sql`${payment.receivedAt} DESC`)
      .limit(limit)
      .offset(offset);

    const data: PaymentItem[] = paymentsResult.map((p) => ({
      id: p.id,
      paymentNumber: String(p.paymentNumber),
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      reference: p.reference,
      receivedAt: format(p.receivedAt, 'yyyy-MM-dd HH:mm:ss'),
      invoiceNumber: p.invoiceNumber,
      patientName: p.patientName ?? 'Unknown',
      clinicName: p.clinicName ?? 'Unknown',
      clinicId: p.organizationId,
    }));

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
