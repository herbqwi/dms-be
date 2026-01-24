import { and, eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { invitation, member, organization, user } from '../../../db/schema';
import type { OrganizationWithOwner, StaffResponse } from './organizations.schema';
import { DentistsService } from '../dentists/dentists.service';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';

export class OrganizationsService {
  constructor(private db: Database) {}

  async getUserOrganizationsWithOwner(userId: string): Promise<OrganizationWithOwner[]> {
    const ownerSubquery = this.db
      .select({
        organizationId: member.organizationId,
        ownerName: user.name,
      })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.role, 'owner'))
      .as('owner_sq');

    const results = await this.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        logo: organization.logo,
        createdAt: organization.createdAt,
        ownerName: ownerSubquery.ownerName,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .leftJoin(ownerSubquery, eq(ownerSubquery.organizationId, organization.id))
      .where(eq(member.userId, userId));

    return results.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      logo: row.logo,
      ownerName: row.ownerName,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getOrganizationStaff(organizationId: string): Promise<StaffResponse> {
    const [membersData, invitationsData] = await Promise.all([
      this.db
        .select({
          id: member.id,
          userId: member.userId,
          role: member.role,
          createdAt: member.createdAt,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(eq(member.organizationId, organizationId)),
      this.db
        .select({
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          organizationId: invitation.organizationId,
          inviterId: invitation.inviterId,
        })
        .from(invitation)
        .where(
          and(eq(invitation.organizationId, organizationId), eq(invitation.status, 'pending'))
        ),
    ]);

    return {
      members: membersData.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        createdAt: m.createdAt.toISOString(),
        user: {
          id: m.user.id,
          name: m.user.name,
          email: m.user.email,
          image: m.user.image,
        },
      })),
      invitations: invitationsData.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        status: i.status,
        expiresAt: i.expiresAt.toISOString(),
        organizationId: i.organizationId,
        inviterId: i.inviterId,
      })),
    };
  }

  async removeStaffMember(organizationId: string, memberId: string): Promise<void> {
    const memberRecord = await this.db.query.member.findFirst({
      where: (members, { and, eq }) => and(eq(members.id, memberId), eq(members.organizationId, organizationId)),
      columns: { id: true, userId: true, role: true },
    });
    if (!memberRecord) {
      throw new NotFoundException('Member not found');
    }
    if (memberRecord.role === 'owner') {
      throw new BadRequestException('Clinic owners cannot be deleted');
    }
    const dentistRecord = await this.db.query.dentist.findFirst({
      where: (d, { and, eq }) =>
        and(eq(d.userId, memberRecord.userId), eq(d.organizationId, organizationId)),
      columns: { id: true, deletedAt: true },
    });
    if (dentistRecord && !dentistRecord.deletedAt) {
      const dentistsService = new DentistsService(this.db);
      await dentistsService.deleteDentist(organizationId, dentistRecord.id);
    }
    await this.db.delete(member).where(eq(member.id, memberId));
  }
}
