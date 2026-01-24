import { and, eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, invitation, member, organization, user } from '../../../db/schema';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import type { DeleteMemberResponse, OrganizationWithOwner, StaffResponse } from './organizations.schema';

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

  async deleteMember(
    organizationId: string,
    memberId: string,
    requestingUserId: string
  ): Promise<DeleteMemberResponse> {
    const [requestingMember, targetMember] = await Promise.all([
      this.db
        .select({ role: member.role })
        .from(member)
        .where(and(eq(member.userId, requestingUserId), eq(member.organizationId, organizationId)))
        .limit(1),
      this.db
        .select({
          id: member.id,
          userId: member.userId,
          role: member.role,
          organizationId: member.organizationId,
        })
        .from(member)
        .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
        .limit(1),
    ]);
    if (requestingMember.length === 0) {
      throw new ForbiddenException('You are not a member of this organization');
    }
    const requesterRole = requestingMember[0].role;
    if (requesterRole !== 'owner' && requesterRole !== 'admin') {
      throw new ForbiddenException('Only owners and admins can remove members');
    }
    if (targetMember.length === 0) {
      throw new NotFoundException('Member not found');
    }
    const target = targetMember[0];
    if (target.role === 'owner') {
      throw new ForbiddenException('Cannot remove the organization owner');
    }
    if (target.userId === requestingUserId) {
      throw new ForbiddenException('Cannot remove yourself');
    }
    if (requesterRole === 'admin' && target.role === 'admin') {
      throw new ForbiddenException('Admins cannot remove other admins');
    }
    await this.db.transaction(async (tx) => {
      await tx.delete(dentist).where(and(eq(dentist.userId, target.userId), eq(dentist.organizationId, organizationId)));
      await tx.delete(member).where(eq(member.id, memberId));
    });
    return { success: true };
  }
}
