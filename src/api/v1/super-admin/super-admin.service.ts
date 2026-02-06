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

import type { Database } from '../../../db';
import { invoice, patient, payment } from '../../../db/schema';
import { user } from '../../../db/schema/auth.schema';
import { subscription } from '../../../db/schema/auth.schema';
import { member, organization } from '../../../db/schema/organization.schema';
import { BadRequestException,NotFoundException } from '../../../lib/exceptions';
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
    const [totalUsersResult] = await this.db
      .select({ count: count() })
      .from(user);

    const [freeTrialUsersResult] = await this.db
      .select({ count: count() })
      .from(subscription)
      .where(
        and(
          eq(subscription.status, 'trialing'),
          sql`${subscription.trialEnd} > NOW()`
        )
      );

    const [totalPatientsResult] = await this.db
      .select({ count: count() })
      .from(patient);

    const [totalCashResult] = await this.db
      .select({
        total: sql<number>`COALESCE(SUM(${invoice.paidAmount}), 0)::integer`.as('total'),
      })
      .from(invoice)
      .where(sql`${invoice.status} != 'cancelled'`);

    return {
      totalUsers: totalUsersResult?.count ?? 0,
      freeTrialUsers: freeTrialUsersResult?.count ?? 0,
      totalPatients: totalPatientsResult?.count ?? 0,
      totalCashManaged: Number(totalCashResult?.total ?? 0),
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

    const users = await this.db
      .select({
        createdAt: user.createdAt,
      })
      .from(user)
      .where(
        and(
          sql`${user.createdAt} >= ${startDate}`,
          sql`${user.createdAt} <= ${addDays(endDate, 1)}`
        )
      );

    const data = periods.map((p) => {
      const periodUsers = users.filter(
        (u) => u.createdAt >= p.start && u.createdAt <= p.end
      );
      return {
        periodStart: format(p.start, 'yyyy-MM-dd'),
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        count: periodUsers.length,
      };
    });

    const total = data.reduce((sum, d) => sum + d.count, 0);

    return { data, total };
  }

  async getUsers(query: UsersQuery): Promise<UsersListResponse> {
    const { page, limit, search } = query;
    const offset = (page - 1) * limit;

    const whereConditions = search
      ? or(
          ilike(user.name, `%${search}%`),
          ilike(user.email, `%${search}%`)
        )
      : undefined;

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(user)
      .where(whereConditions);

    const total = totalResult?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    const usersResult = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin: user.isSuperAdmin,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(whereConditions)
      .orderBy(sql`${user.createdAt} DESC`)
      .limit(limit)
      .offset(offset);

    const userIds = usersResult.map((u) => u.id);

    const clinicsCounts =
      userIds.length > 0
        ? await this.db
            .select({
              userId: member.userId,
              count: count(),
            })
            .from(member)
            .where(sql`${member.userId} IN ${userIds}`)
            .groupBy(member.userId)
        : [];

    const clinicsCountMap = new Map(clinicsCounts.map((c) => [c.userId, c.count]));

    const data: UserItem[] = usersResult.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      image: u.image,
      isSuperAdmin: u.isSuperAdmin,
      emailVerified: u.emailVerified,
      clinicsCount: clinicsCountMap.get(u.id) ?? 0,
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

    await this.db
      .update(user)
      .set({ isSuperAdmin: newStatus })
      .where(eq(user.id, userId));

    return {
      id: userId,
      isSuperAdmin: newStatus,
    };
  }

  async getClinics(query: ClinicsQuery): Promise<ClinicsListResponse> {
    const { page, limit, search } = query;
    const offset = (page - 1) * limit;

    const whereConditions = search
      ? or(
          ilike(organization.name, `%${search}%`),
          ilike(organization.slug, `%${search}%`)
        )
      : undefined;

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(organization)
      .where(whereConditions);

    const total = totalResult?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    const clinicsResult = await this.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        logo: organization.logo,
        createdAt: organization.createdAt,
      })
      .from(organization)
      .where(whereConditions)
      .orderBy(sql`${organization.createdAt} DESC`)
      .limit(limit)
      .offset(offset);

    const clinicIds = clinicsResult.map((c) => c.id);

    const ownerMembers =
      clinicIds.length > 0
        ? await this.db
            .select({
              organizationId: member.organizationId,
              userName: user.name,
              userEmail: user.email,
            })
            .from(member)
            .innerJoin(user, eq(member.userId, user.id))
            .where(
              and(
                sql`${member.organizationId} IN ${clinicIds}`,
                eq(member.role, 'owner')
              )
            )
        : [];

    const ownerMap = new Map(
      ownerMembers.map((o) => [o.organizationId, { name: o.userName, email: o.userEmail }])
    );

    const membersCounts =
      clinicIds.length > 0
        ? await this.db
            .select({
              organizationId: member.organizationId,
              count: count(),
            })
            .from(member)
            .where(sql`${member.organizationId} IN ${clinicIds}`)
            .groupBy(member.organizationId)
        : [];

    const membersCountMap = new Map(membersCounts.map((m) => [m.organizationId, m.count]));

    const patientsCounts =
      clinicIds.length > 0
        ? await this.db
            .select({
              organizationId: patient.organizationId,
              count: count(),
            })
            .from(patient)
            .where(sql`${patient.organizationId} IN ${clinicIds}`)
            .groupBy(patient.organizationId)
        : [];

    const patientsCountMap = new Map(patientsCounts.map((p) => [p.organizationId, p.count]));

    const subscriptions =
      clinicIds.length > 0
        ? await this.db
            .select({
              referenceId: subscription.referenceId,
              plan: subscription.plan,
              status: subscription.status,
            })
            .from(subscription)
            .where(sql`${subscription.referenceId} IN ${clinicIds}`)
        : [];

    const subscriptionMap = new Map(
      subscriptions.map((s) => [s.referenceId, { plan: s.plan, status: s.status }])
    );

    const data: ClinicItem[] = clinicsResult.map((c) => {
      const owner = ownerMap.get(c.id);
      const sub = subscriptionMap.get(c.id);
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        logo: c.logo,
        ownerName: owner?.name ?? 'Unknown',
        ownerEmail: owner?.email ?? '',
        subscriptionPlan: sub?.plan ?? null,
        subscriptionStatus: sub?.status ?? null,
        membersCount: membersCountMap.get(c.id) ?? 0,
        patientsCount: patientsCountMap.get(c.id) ?? 0,
        createdAt: format(c.createdAt, 'yyyy-MM-dd'),
      };
    });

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

    const baseConditions = clinicId
      ? eq(invoice.organizationId, clinicId)
      : undefined;

    const searchConditions = search
      ? or(
          ilike(payment.paymentNumber, `%${search}%`),
          ilike(payment.reference, `%${search}%`)
        )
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
        patientId: invoice.patientId,
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .where(whereConditions)
      .orderBy(sql`${payment.receivedAt} DESC`)
      .limit(limit)
      .offset(offset);

    const organizationIds = [...new Set(paymentsResult.map((p) => p.organizationId))];
    const patientIds = [...new Set(paymentsResult.map((p) => p.patientId))];

    const organizations =
      organizationIds.length > 0
        ? await this.db
            .select({
              id: organization.id,
              name: organization.name,
            })
            .from(organization)
            .where(sql`${organization.id} IN ${organizationIds}`)
        : [];

    const organizationMap = new Map(organizations.map((o) => [o.id, o.name]));

    const patients =
      patientIds.length > 0
        ? await this.db
            .select({
              id: patient.id,
              firstName: patient.firstName,
              lastName: patient.lastName,
            })
            .from(patient)
            .where(sql`${patient.id} IN ${patientIds}`)
        : [];

    const patientMap = new Map(
      patients.map((p) => [p.id, `${p.firstName} ${p.lastName}`])
    );

    const data: PaymentItem[] = paymentsResult.map((p) => ({
      id: p.id,
      paymentNumber: String(p.paymentNumber),
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      reference: p.reference,
      receivedAt: format(p.receivedAt, 'yyyy-MM-dd HH:mm:ss'),
      invoiceNumber: p.invoiceNumber,
      patientName: patientMap.get(p.patientId) ?? 'Unknown',
      clinicName: organizationMap.get(p.organizationId) ?? 'Unknown',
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
