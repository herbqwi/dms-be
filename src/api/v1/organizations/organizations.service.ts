import { and, asc, count, desc, eq, ilike, isNull, ne, or } from 'drizzle-orm';

import { SYSTEM_ROLES } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  dentist,
  invitation,
  member,
  organization,
  ownershipTransferOtp,
  subscription,
  user,
} from '../../../db/schema';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';
import { calculateOffset, calculateTotalPages } from '../../../lib/pagination';
import { sendEmail } from '../../../services/email';
import { getOwnershipTransferOtpTemplate } from '../../../services/email-templates';
import { archiveDentistProfile } from '../dentists/dentists.archive';
import type {
  ConfirmTransferResponse,
  DeleteMemberResponse,
  EligibleOwnersResponse,
  OrganizationWithOwner,
  RequestTransferOtpResponse,
  StaffPaginatedResponse,
  StaffQuery,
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
        subStatus: subscription.status,
        subTrialEnd: subscription.trialEnd,
        subPeriodEnd: subscription.periodEnd,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .leftJoin(ownerSubquery, eq(ownerSubquery.organizationId, organization.id))
      .leftJoin(subscription, eq(subscription.referenceId, organization.id))
      .where(and(eq(member.userId, userId), ne(member.role, SYSTEM_ROLES.PATIENT)));

    const now = new Date();
    const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000;

    return results.map((row) => {
      const status = row.subStatus ?? 'none';
      const trialEnd = row.subTrialEnd ?? null;
      const periodEnd = row.subPeriodEnd ?? null;

      const isTrialExpired = status === 'trialing' && trialEnd ? now > trialEnd : false;

      let hasActiveSubscription = false;
      if (status === 'active' || status === 'trialing') {
        hasActiveSubscription = true;
      } else if (status === 'past_due' && periodEnd) {
        hasActiveSubscription = now < new Date(periodEnd.getTime() + GRACE_PERIOD_MS);
      }

      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        logo: row.logo,
        ownerName: row.ownerName,
        createdAt: row.createdAt.toISOString(),
        hasAccess: hasActiveSubscription && !isTrialExpired,
        isTrialExpired,
      };
    });
  }

  async getOrganizationStaff(
    organizationId: string,
    query: Partial<StaffQuery> = {}
  ): Promise<StaffPaginatedResponse> {
    const searchPattern = query.search ? `%${query.search}%` : null;
    const roleFilter = query.role;
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const offset = calculateOffset(page, limit);
    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const memberConditions = [
      eq(member.organizationId, organizationId),
      ne(member.role, SYSTEM_ROLES.PATIENT),
    ];

    if (searchPattern) {
      memberConditions.push(or(ilike(user.name, searchPattern), ilike(user.email, searchPattern))!);
    }

    if (roleFilter) {
      memberConditions.push(eq(member.role, roleFilter));
    }

    const memberSortFieldMap = {
      createdAt: member.createdAt,
      name: user.name,
      email: user.email,
      role: member.role,
    } as const;
    const invitationSortFieldMap = {
      createdAt: invitation.expiresAt,
      name: invitation.email,
      email: invitation.email,
      role: invitation.role,
    } as const;
    const memberOrderByField = memberSortFieldMap[sortBy];
    const invitationOrderByField = invitationSortFieldMap[sortBy];

    const [membersData, totalCountResult] = await Promise.all([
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
        .where(and(...memberConditions))
        .orderBy(sortDir(memberOrderByField))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(and(...memberConditions)),
    ]);

    const total = totalCountResult[0]?.count ?? 0;
    const totalPages = calculateTotalPages(total, limit);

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

    const invitationsData = await this.db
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
      .where(and(...invitationConditions))
      .orderBy(sortDir(invitationOrderByField));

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
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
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
      const activeDentistProfile = await tx.query.dentist.findFirst({
        where: and(eq(dentist.memberId, memberId), isNull(dentist.deletedAt)),
        columns: { id: true },
      });

      if (activeDentistProfile) {
        await archiveDentistProfile(tx, organizationId, activeDentistProfile.id);
      }

      await tx.delete(member).where(eq(member.id, memberId));
    });
    return { success: true, removedUserId: target.userId };
  }

  async getEligibleOwners(
    organizationId: string,
    requestingUserId: string
  ): Promise<EligibleOwnersResponse> {
    const requesterMembership = await this.db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, requestingUserId), eq(member.organizationId, organizationId)))
      .limit(1);

    const requester = requesterMembership[0];
    if (!requester || requester.role !== 'owner') {
      throw new ForbiddenException('Only the owner can transfer ownership');
    }

    const eligibleMembers = await this.db
      .select({
        id: member.id,
        userId: member.userId,
        role: member.role,
        userName: user.name,
        userEmail: user.email,
        userImage: user.image,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(and(eq(member.organizationId, organizationId), ne(member.userId, requestingUserId)));

    return {
      owners: eligibleMembers.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.userName,
        email: m.userEmail,
        image: m.userImage,
        role: m.role,
      })),
    };
  }

  async requestTransferOtp(
    organizationId: string,
    requestingUserId: string,
    newOwnerId: string
  ): Promise<RequestTransferOtpResponse> {
    if (newOwnerId === requestingUserId) {
      throw new BadRequestException('Cannot transfer ownership to yourself');
    }

    const [requesterResult, newOwnerResult] = await Promise.all([
      this.db
        .select({
          role: member.role,
          userName: user.name,
          userEmail: user.email,
          userImage: user.image,
          orgName: organization.name,
        })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .innerJoin(organization, eq(organization.id, member.organizationId))
        .where(and(eq(member.userId, requestingUserId), eq(member.organizationId, organizationId)))
        .limit(1),
      this.db
        .select({
          memberId: member.id,
          userName: user.name,
        })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(and(eq(member.userId, newOwnerId), eq(member.organizationId, organizationId)))
        .limit(1),
    ]);

    const requester = requesterResult[0];
    if (!requester || requester.role !== 'owner') {
      throw new ForbiddenException('Only the owner can transfer ownership');
    }

    const newOwnerInfo = newOwnerResult[0];
    if (!newOwnerInfo) {
      throw new NotFoundException('New owner must be a member of this organization');
    }

    const org = { name: requester.orgName };
    const requesterInfo = {
      name: requester.userName,
      email: requester.userEmail,
      image: requester.userImage,
    };

    await this.db
      .delete(ownershipTransferOtp)
      .where(
        and(
          eq(ownershipTransferOtp.organizationId, organizationId),
          eq(ownershipTransferOtp.currentOwnerId, requestingUserId)
        )
      );

    const otp = this.generateOtp();
    const otpHash = await Bun.password.hash(otp, { algorithm: 'bcrypt', cost: 10 });
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.db.insert(ownershipTransferOtp).values({
      id: crypto.randomUUID(),
      organizationId,
      currentOwnerId: requestingUserId,
      newOwnerId,
      otpHash,
      expiresAt,
    });

    const emailTemplate = getOwnershipTransferOtpTemplate(
      requesterInfo.name || requesterInfo.email,
      org.name,
      newOwnerInfo.userName,
      otp,
      requesterInfo.image || undefined
    );

    await sendEmail(requesterInfo.email, 'Ownership Transfer Verification - Naab', emailTemplate);

    return {
      success: true,
      message: 'Verification code sent to your email',
    };
  }

  async confirmTransfer(
    organizationId: string,
    requestingUserId: string,
    otp: string
  ): Promise<ConfirmTransferResponse> {
    const pendingTransfer = await this.db
      .select()
      .from(ownershipTransferOtp)
      .where(
        and(
          eq(ownershipTransferOtp.organizationId, organizationId),
          eq(ownershipTransferOtp.currentOwnerId, requestingUserId)
        )
      )
      .limit(1);

    const transfer = pendingTransfer[0];
    if (!transfer) {
      throw new BadRequestException('No pending transfer found', 'OTP_INVALID');
    }

    if (transfer.expiresAt < new Date()) {
      await this.db.delete(ownershipTransferOtp).where(eq(ownershipTransferOtp.id, transfer.id));
      throw new BadRequestException('Verification code has expired', 'OTP_EXPIRED');
    }

    const isValid = await Bun.password.verify(otp, transfer.otpHash);
    if (!isValid) {
      throw new BadRequestException('Invalid verification code', 'OTP_INVALID');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(member)
        .set({ role: 'admin' })
        .where(and(eq(member.userId, requestingUserId), eq(member.organizationId, organizationId)));

      await tx
        .update(member)
        .set({ role: 'owner' })
        .where(
          and(eq(member.userId, transfer.newOwnerId), eq(member.organizationId, organizationId))
        );

      await tx.delete(ownershipTransferOtp).where(eq(ownershipTransferOtp.id, transfer.id));
    });

    return {
      success: true,
      message: 'Ownership transferred successfully',
    };
  }

  private generateOtp(): string {
    const chars = '0123456789';
    let otp = '';
    for (let i = 0; i < 6; i++) {
      otp += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return otp;
  }
}
