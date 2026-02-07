import { and, eq, inArray, ne } from 'drizzle-orm';

import type { Database } from '../../../db';
import { member, organization, subscription, user } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import type {
  EligibleOwnersResponse,
  InitiateAccountDeletionBody,
  InitiateAccountDeletionResponse,
  OwnedClinicsResponse,
} from './account-deletion.schema';

export class AccountDeletionService {
  constructor(private db: Database) {}

  async getOwnedClinics(userId: string): Promise<OwnedClinicsResponse> {
    const ownedMemberships = await this.db
      .select({
        organizationId: member.organizationId,
        orgName: organization.name,
        orgSlug: organization.slug,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(and(eq(member.userId, userId), eq(member.role, 'owner')));
    return {
      clinics: ownedMemberships.map((m) => ({
        id: m.organizationId,
        name: m.orgName,
        slug: m.orgSlug,
      })),
      isOwner: ownedMemberships.length > 0,
    };
  }

  async getEligibleOwners(userId: string): Promise<EligibleOwnersResponse> {
    const ownedClinics = await this.getOwnedClinics(userId);
    if (!ownedClinics.isOwner) {
      return { owners: [] };
    }
    const organizationIds = ownedClinics.clinics.map((c) => c.id);
    const eligibleMembers = await this.db
      .select({
        id: member.id,
        userId: member.userId,
        organizationId: member.organizationId,
        role: member.role,
        userName: user.name,
        userEmail: user.email,
        userImage: user.image,
        organizationName: organization.name,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(and(inArray(member.organizationId, organizationIds), ne(member.userId, userId)));
    return {
      owners: eligibleMembers.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.userName,
        email: m.userEmail,
        image: m.userImage,
        organizationId: m.organizationId,
        organizationName: m.organizationName,
        role: m.role,
      })),
    };
  }

  private async deleteUser(userId: string): Promise<void> {
    await this.db.delete(user).where(eq(user.id, userId));
  }

  async initiateAccountDeletion(
    userId: string,
    userEmail: string,
    body: InitiateAccountDeletionBody
  ): Promise<InitiateAccountDeletionResponse> {
    if (body.confirmEmail.toLowerCase() !== userEmail.toLowerCase()) {
      throw new BadRequestException('Confirmation email does not match your account email');
    }
    const ownedClinics = await this.getOwnedClinics(userId);
    if (!ownedClinics.isOwner) {
      await this.deleteUser(userId);
      return {
        success: true,
        message: 'Account deleted successfully',
        clinicsDeleted: false,
        ownershipTransferred: false,
      };
    }
    if (!body.newOwnerId) {
      const clinicIds = ownedClinics.clinics.map((c) => c.id);
      await this.db.transaction(async (tx) => {
        await tx.delete(subscription).where(inArray(subscription.referenceId, clinicIds));
        await tx.delete(organization).where(inArray(organization.id, clinicIds));
        await tx.delete(user).where(eq(user.id, userId));
      });
      return {
        success: true,
        message: 'Account and all owned clinics deleted successfully',
        clinicsDeleted: true,
        ownershipTransferred: false,
      };
    }
    if (body.newOwnerId === userId) {
      throw new BadRequestException('Cannot transfer ownership to yourself');
    }
    const newOwnerUser = await this.db
      .select()
      .from(user)
      .where(eq(user.id, body.newOwnerId))
      .limit(1);
    if (!newOwnerUser[0]) {
      throw new NotFoundException('New owner not found');
    }
    const clinicIds = ownedClinics.clinics.map((c) => c.id);
    await this.db.transaction(async (tx) => {
      const existingMemberships = await tx
        .select({ id: member.id, organizationId: member.organizationId })
        .from(member)
        .where(and(inArray(member.organizationId, clinicIds), eq(member.userId, body.newOwnerId!)));

      const existingOrgIds = new Set(existingMemberships.map((m) => m.organizationId));

      if (existingMemberships.length > 0) {
        await tx
          .update(member)
          .set({ role: 'owner' })
          .where(
            inArray(
              member.id,
              existingMemberships.map((m) => m.id)
            )
          );
      }

      const newOrgIds = clinicIds.filter((id) => !existingOrgIds.has(id));
      if (newOrgIds.length > 0) {
        await tx.insert(member).values(
          newOrgIds.map((orgId) => ({
            id: crypto.randomUUID(),
            userId: body.newOwnerId!,
            organizationId: orgId,
            role: 'owner' as const,
          }))
        );
      }

      await tx.delete(user).where(eq(user.id, userId));
    });
    return {
      success: true,
      message: 'Ownership transferred and account deleted successfully',
      clinicsDeleted: false,
      ownershipTransferred: true,
    };
  }
}
