import { and, count, desc, eq, inArray } from 'drizzle-orm';

import { SYSTEM_ROLES } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  branch,
  dentist,
  member,
  notification,
  organization,
  patient,
  user,
  visit,
} from '../../../db/schema';
import { BadRequestException, ConflictException, NotFoundException } from '../../../lib/exceptions';
import { createPaginatedResponse, type PaginatedResponse } from '../../../lib/pagination';
import type {
  PatientClinicResponse,
  PatientProfileResponse,
  PatientVisitResponse,
} from './patient-portal.schema';

export class PatientPortalService {
  constructor(private db: Database) {}

  async linkPatient(
    userId: string,
    input: { code?: string; token?: string }
  ): Promise<{ patientId: string; organizationId: string; clinicName: string }> {
    if (!input.code && !input.token) {
      throw new BadRequestException('Either code or token must be provided');
    }

    let patientRecord: {
      id: string;
      firstName: string;
      lastName: string;
      organizationId: string;
      userId: string | null;
    } | null = null;

    if (input.code) {
      patientRecord =
        (await this.db.query.patient.findFirst({
          where: eq(patient.linkCode, input.code.toUpperCase()),
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            organizationId: true,
            userId: true,
          },
        })) ?? null;
    } else if (input.token) {
      patientRecord =
        (await this.db.query.patient.findFirst({
          where: eq(patient.linkToken, input.token),
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            organizationId: true,
            userId: true,
          },
        })) ?? null;
    }

    if (!patientRecord) {
      throw new NotFoundException('Invalid link code or token', 'INVALID_LINK_CODE');
    }

    if (patientRecord.userId && patientRecord.userId !== userId) {
      throw new ConflictException(
        'This patient record is already linked to another account',
        'PATIENT_ALREADY_LINKED'
      );
    }

    const org = await this.db.query.organization.findFirst({
      where: eq(organization.id, patientRecord.organizationId),
      columns: { id: true, name: true },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    await this.db.transaction(async (tx) => {
      if (!patientRecord.userId) {
        await tx.update(patient).set({ userId }).where(eq(patient.id, patientRecord.id));
      }

      const existingMember = await tx.query.member.findFirst({
        where: and(
          eq(member.userId, userId),
          eq(member.organizationId, patientRecord.organizationId)
        ),
        columns: { id: true },
      });

      if (!existingMember) {
        await tx.insert(member).values({
          id: crypto.randomUUID(),
          userId,
          organizationId: patientRecord.organizationId,
          role: SYSTEM_ROLES.PATIENT,
        });
      }
    });

    return {
      patientId: patientRecord.id,
      organizationId: patientRecord.organizationId,
      clinicName: org.name,
    };
  }

  async getMyVisits(
    userId: string,
    filters: { status?: string; page: number; limit: number }
  ): Promise<PaginatedResponse<PatientVisitResponse>> {
    const linkedPatients = await this.db
      .select({ id: patient.id })
      .from(patient)
      .where(eq(patient.userId, userId));

    if (linkedPatients.length === 0) {
      return createPaginatedResponse([], 0, filters.page, filters.limit);
    }

    const patientIds = linkedPatients.map((p) => p.id);

    const conditions = [inArray(visit.patientId, patientIds)];
    if (filters.status) {
      conditions.push(eq(visit.status, filters.status as (typeof visit.status.enumValues)[number]));
    }

    const whereClause = and(...conditions);
    const offset = (filters.page - 1) * filters.limit;

    const [visits, totalResult] = await Promise.all([
      this.db
        .select({
          id: visit.id,
          title: visit.title,
          status: visit.status,
          scheduledAt: visit.scheduledAt,
          completedAt: visit.completedAt,
          createdAt: visit.createdAt,
          updatedAt: visit.updatedAt,
          organizationId: visit.organizationId,
          dentistName: user.name,
          clinicName: organization.name,
          clinicLogo: organization.logo,
          branchName: branch.name,
        })
        .from(visit)
        .innerJoin(patient, eq(visit.patientId, patient.id))
        .innerJoin(organization, eq(visit.organizationId, organization.id))
        .leftJoin(branch, eq(visit.branchId, branch.id))
        .leftJoin(dentist, eq(visit.dentistId, dentist.id))
        .leftJoin(member, eq(dentist.memberId, member.id))
        .leftJoin(user, eq(member.userId, user.id))
        .where(whereClause)
        .orderBy(desc(visit.scheduledAt), desc(visit.createdAt))
        .limit(filters.limit)
        .offset(offset),
      this.db.select({ count: count() }).from(visit).where(whereClause),
    ]);

    const data: PatientVisitResponse[] = visits.map((v) => ({
      id: v.id,
      title: v.title,
      status: v.status,
      scheduledAt: v.scheduledAt?.toISOString() ?? null,
      completedAt: v.completedAt?.toISOString() ?? null,
      dentistName: v.dentistName,
      clinicName: v.clinicName,
      clinicLogo: v.clinicLogo,
      branchName: v.branchName,
      organizationId: v.organizationId,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    }));

    const total = totalResult[0]?.count ?? 0;
    return createPaginatedResponse(data, total, filters.page, filters.limit);
  }

  async getMyClinics(userId: string): Promise<{ data: PatientClinicResponse[] }> {
    const linkedPatients = await this.db
      .select({
        organizationId: patient.organizationId,
      })
      .from(patient)
      .where(eq(patient.userId, userId));

    if (linkedPatients.length === 0) {
      return { data: [] };
    }

    const orgIds = [...new Set(linkedPatients.map((p) => p.organizationId))];

    const orgs = await this.db
      .select({
        id: organization.id,
        name: organization.name,
        logo: organization.logo,
      })
      .from(organization)
      .where(inArray(organization.id, orgIds));

    const branches = await this.db
      .select({
        id: branch.id,
        name: branch.name,
        phone: branch.phone,
        address: branch.address,
        city: branch.city,
        organizationId: branch.organizationId,
      })
      .from(branch)
      .where(and(inArray(branch.organizationId, orgIds), eq(branch.isActive, true)));

    const branchMap = new Map<string, typeof branches>();
    for (const b of branches) {
      const existing = branchMap.get(b.organizationId) ?? [];
      existing.push(b);
      branchMap.set(b.organizationId, existing);
    }

    const data: PatientClinicResponse[] = orgs.map((org) => ({
      id: org.id,
      name: org.name,
      logo: org.logo,
      branches: (branchMap.get(org.id) ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        phone: b.phone,
        address: b.address,
        city: b.city,
      })),
    }));

    return { data };
  }

  async getMyNotifications(userId: string, filters: { page: number; limit: number }) {
    const offset = (filters.page - 1) * filters.limit;

    const [notifications, totalResult] = await Promise.all([
      this.db
        .select({
          id: notification.id,
          type: notification.type,
          titleKey: notification.titleKey,
          descriptionKey: notification.descriptionKey,
          metadata: notification.metadata,
          isRead: notification.isRead,
          organizationId: notification.organizationId,
          clinicName: organization.name,
          createdAt: notification.createdAt,
          updatedAt: notification.updatedAt,
        })
        .from(notification)
        .innerJoin(organization, eq(notification.organizationId, organization.id))
        .where(eq(notification.userId, userId))
        .orderBy(desc(notification.createdAt))
        .limit(filters.limit)
        .offset(offset),
      this.db.select({ count: count() }).from(notification).where(eq(notification.userId, userId)),
    ]);

    const data = notifications.map((n) => ({
      id: n.id,
      type: n.type,
      titleKey: n.titleKey,
      descriptionKey: n.descriptionKey,
      metadata: n.metadata,
      isRead: n.isRead,
      organizationId: n.organizationId,
      clinicName: n.clinicName,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    }));

    const total = totalResult[0]?.count ?? 0;
    return createPaginatedResponse(data, total, filters.page, filters.limit);
  }

  async getMyProfile(userId: string): Promise<PatientProfileResponse> {
    const userRecord = await this.db.query.user.findFirst({
      where: eq(user.id, userId),
      columns: { id: true, name: true, email: true, image: true },
    });

    if (!userRecord) {
      throw new NotFoundException('User not found');
    }

    const linkedPatients = await this.db
      .select({
        patientId: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        organizationId: patient.organizationId,
        clinicName: organization.name,
      })
      .from(patient)
      .innerJoin(organization, eq(patient.organizationId, organization.id))
      .where(eq(patient.userId, userId));

    return {
      userId: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      image: userRecord.image,
      linkedPatients: linkedPatients.map((lp) => ({
        patientId: lp.patientId,
        firstName: lp.firstName,
        lastName: lp.lastName,
        clinicName: lp.clinicName,
        organizationId: lp.organizationId,
      })),
    };
  }
}
