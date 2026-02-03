import { and, eq, ilike, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, invitation, member, organization, user } from '../../../db/schema';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { getSubscriptionInfo } from '../../../lib/subscription-limits';
import type {
  DeleteMemberResponse,
  OrganizationWithOwner,
  StaffQuery,
  StaffResponse,
} from './organizations.schema';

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

    const organizationsWithSubscription = await Promise.all(
      results.map(async (row) => {
        const subscriptionInfo = await getSubscriptionInfo(this.db, row.id);
        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          logo: row.logo,
          ownerName: row.ownerName,
          createdAt: row.createdAt.toISOString(),
          hasAccess: subscriptionInfo.hasAccess,
          isTrialExpired: subscriptionInfo.isTrialExpired,
        };
      })
    );

    return organizationsWithSubscription;
  }

  async getOrganizationStaff(
    organizationId: string,
    query: StaffQuery = {}
  ): Promise<StaffResponse> {
    const searchPattern = query.search ? `%${query.search}%` : null;
    const roleFilter = query.role;

    const memberConditions = [eq(member.organizationId, organizationId)];

    if (searchPattern) {
      memberConditions.push(
        or(ilike(user.name, searchPattern), ilike(user.email, searchPattern))!
      );
    }

    if (roleFilter) {
      memberConditions.push(eq(member.role, roleFilter));
    }

    const membersQuery = this.db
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
      .where(and(...memberConditions));

    const invitationConditions = [
      eq(invitation.organizationId, organizationId),
      eq(invitation.status, 'pending'),
    ];

    if (searchPattern) {
      invitationConditions.push(ilike(invitation.email, searchPattern));
    }

    if (roleFilter) {
      invitationConditions.push(eq(invitation.role, roleFilter));
    }

    const invitationsQuery = this.db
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
      .where(and(...invitationConditions));

    const [membersData, invitationsData] = await Promise.all([membersQuery, invitationsQuery]);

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
    const requester = requestingMember[0];
    if (!requester) {
      throw new ForbiddenException('You are not a member of this organization');
    }
    if (requester.role !== 'owner' && requester.role !== 'admin') {
      throw new ForbiddenException('Only owners and admins can remove members');
    }
    const target = targetMember[0];
    if (!target) {
      throw new NotFoundException('Member not found');
    }
    if (target.role === 'owner') {
      throw new ForbiddenException('Cannot remove the organization owner');
    }
    if (target.userId === requestingUserId) {
      throw new ForbiddenException('Cannot remove yourself');
    }
    if (requester.role === 'admin' && target.role === 'admin') {
      throw new ForbiddenException('Admins cannot remove other admins');
    }
    await this.db.transaction(async (tx) => {
      await tx
        .delete(dentist)
        .where(and(eq(dentist.userId, target.userId), eq(dentist.organizationId, organizationId)));
      await tx.delete(member).where(eq(member.id, memberId));
    });
    return { success: true, removedUserId: target.userId };
  }
}
