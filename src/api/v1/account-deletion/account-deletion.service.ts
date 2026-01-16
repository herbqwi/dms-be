import { and, eq, inArray, ne } from 'drizzle-orm';

import { auth } from '../../../config/auth';
import type { Database } from '../../../db';
import { member, organization, user } from '../../../db/schema';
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
      await auth.api.deleteUser({ body: { callbackURL: '/' }, headers: {} });
      return {
        success: true,
        message: 'Account deleted successfully',
        clinicsDeleted: false,
        ownershipTransferred: false,
      };
    }
    if (!body.newOwnerId) {
      await this.db.transaction(async (tx) => {
        for (const clinic of ownedClinics.clinics) {
          await tx.delete(organization).where(eq(organization.id, clinic.id));
        }
      });
      await auth.api.deleteUser({ body: { callbackURL: '/' }, headers: {} });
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
    const newOwnerUser = await this.db.select().from(user).where(eq(user.id, body.newOwnerId)).limit(1);
    if (!newOwnerUser[0]) {
      throw new NotFoundException('New owner not found');
    }
    await this.db.transaction(async (tx) => {
      for (const clinic of ownedClinics.clinics) {
        await tx
          .update(member)
          .set({ role: 'admin' })
          .where(and(eq(member.organizationId, clinic.id), eq(member.userId, userId)));
        const existingMembership = await tx
          .select()
          .from(member)
          .where(and(eq(member.organizationId, clinic.id), eq(member.userId, body.newOwnerId!)))
          .limit(1);
        if (existingMembership[0]) {
          await tx.update(member).set({ role: 'owner' }).where(eq(member.id, existingMembership[0].id));
        } else {
          await tx.insert(member).values({
            id: crypto.randomUUID(),
            userId: body.newOwnerId!,
            organizationId: clinic.id,
            role: 'owner',
          });
        }
      }
    });
    await auth.api.deleteUser({ body: { callbackURL: '/' }, headers: {} });
    return {
      success: true,
      message: 'Ownership transferred and account deleted successfully',
      clinicsDeleted: false,
      ownershipTransferred: true,
    };
  }
}
