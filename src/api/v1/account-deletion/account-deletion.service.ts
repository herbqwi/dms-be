import { and, eq } from 'drizzle-orm';

import { auth } from '../../../config/auth';
import type { Database } from '../../../db';
import { invitation, member, organization, pendingAccountDeletion } from '../../../db/schema';
import { BadRequestException, ConflictException, NotFoundException } from '../../../lib/exceptions';
import type {
  AcceptOwnershipTransferBody,
  AcceptOwnershipTransferResponse,
  CancelAccountDeletionResponse,
  InitiateAccountDeletionBody,
  InitiateAccountDeletionResponse,
  OwnedClinicsResponse,
  PendingDeletionStatusResponse,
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

  async getPendingDeletionStatus(userId: string): Promise<PendingDeletionStatusResponse> {
    const pending = await this.db
      .select()
      .from(pendingAccountDeletion)
      .where(
        and(eq(pendingAccountDeletion.userId, userId), eq(pendingAccountDeletion.status, 'pending'))
      )
      .limit(1);

    const pendingRecord = pending[0];
    if (!pendingRecord) {
      return {
        hasPendingDeletion: false,
        pendingDeletion: null,
      };
    }

    return {
      hasPendingDeletion: true,
      pendingDeletion: {
        id: pendingRecord.id,
        newOwnerEmail: pendingRecord.newOwnerEmail,
        status: pendingRecord.status as 'pending' | 'completed' | 'cancelled',
        createdAt: pendingRecord.createdAt.toISOString(),
      },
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

    const existingPending = await this.db
      .select()
      .from(pendingAccountDeletion)
      .where(
        and(eq(pendingAccountDeletion.userId, userId), eq(pendingAccountDeletion.status, 'pending'))
      )
      .limit(1);

    if (existingPending.length > 0) {
      throw new ConflictException('You already have a pending account deletion request');
    }

    const ownedClinics = await this.getOwnedClinics(userId);

    if (!ownedClinics.isOwner) {
      await auth.api.deleteUser({ body: { callbackURL: '/' }, headers: {} });
      return {
        success: true,
        message: 'Account deleted successfully',
        clinicsDeleted: false,
      };
    }

    if (!body.newOwnerEmail) {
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
      };
    }

    if (body.newOwnerEmail.toLowerCase() === userEmail.toLowerCase()) {
      throw new BadRequestException('Cannot transfer ownership to yourself');
    }

    const pendingDeletionId = crypto.randomUUID();

    await this.db.insert(pendingAccountDeletion).values({
      id: pendingDeletionId,
      userId,
      newOwnerEmail: body.newOwnerEmail,
      status: 'pending',
    });

    for (const clinic of ownedClinics.clinics) {
      const ownerMember = await this.db
        .select()
        .from(member)
        .where(and(eq(member.organizationId, clinic.id), eq(member.userId, userId)))
        .limit(1);

      const ownerMemberRecord = ownerMember[0];
      if (ownerMemberRecord) {
        await this.db.insert(invitation).values({
          id: crypto.randomUUID(),
          email: body.newOwnerEmail,
          organizationId: clinic.id,
          inviterId: ownerMemberRecord.id,
          role: 'owner',
          status: 'pending',
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
        });
      }
    }

    return {
      success: true,
      message:
        'Ownership transfer invitations sent. Your account will be deleted when the new owner accepts.',
      pendingDeletionId,
      clinicsDeleted: false,
    };
  }

  async cancelAccountDeletion(userId: string): Promise<CancelAccountDeletionResponse> {
    const pending = await this.db
      .select()
      .from(pendingAccountDeletion)
      .where(
        and(eq(pendingAccountDeletion.userId, userId), eq(pendingAccountDeletion.status, 'pending'))
      )
      .limit(1);

    const pendingRecord = pending[0];
    if (!pendingRecord) {
      throw new NotFoundException('No pending account deletion found');
    }

    await this.db
      .update(pendingAccountDeletion)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(pendingAccountDeletion.id, pendingRecord.id));

    const ownedClinics = await this.getOwnedClinics(userId);

    for (const clinic of ownedClinics.clinics) {
      await this.db
        .delete(invitation)
        .where(
          and(
            eq(invitation.organizationId, clinic.id),
            eq(invitation.email, pendingRecord.newOwnerEmail),
            eq(invitation.role, 'owner'),
            eq(invitation.status, 'pending')
          )
        );
    }

    return {
      success: true,
      message: 'Account deletion cancelled successfully',
    };
  }

  async acceptOwnershipTransfer(
    userId: string,
    userEmail: string,
    body: AcceptOwnershipTransferBody
  ): Promise<AcceptOwnershipTransferResponse> {
    const invitationRecord = await this.db
      .select()
      .from(invitation)
      .where(and(eq(invitation.id, body.invitationId), eq(invitation.status, 'pending')))
      .limit(1);

    const inv = invitationRecord[0];
    if (!inv) {
      throw new NotFoundException('Invitation not found or already processed');
    }

    if (inv.email.toLowerCase() !== userEmail.toLowerCase()) {
      throw new BadRequestException('This invitation was not sent to your email address');
    }

    if (inv.role !== 'owner') {
      throw new BadRequestException('This is not an ownership transfer invitation');
    }

    const currentOwner = await this.db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, inv.organizationId), eq(member.role, 'owner')))
      .limit(1);

    const currentOwnerRecord = currentOwner[0];

    await this.db.transaction(async (tx) => {
      if (currentOwnerRecord) {
        await tx
          .update(member)
          .set({ role: 'admin' })
          .where(
            and(
              eq(member.organizationId, inv.organizationId),
              eq(member.userId, currentOwnerRecord.userId)
            )
          );
      }

      const existingMembership = await tx
        .select()
        .from(member)
        .where(and(eq(member.organizationId, inv.organizationId), eq(member.userId, userId)))
        .limit(1);

      if (existingMembership[0]) {
        await tx
          .update(member)
          .set({ role: 'owner' })
          .where(eq(member.id, existingMembership[0].id));
      } else {
        await tx.insert(member).values({
          id: crypto.randomUUID(),
          userId,
          organizationId: inv.organizationId,
          role: 'owner',
        });
      }

      await tx.update(invitation).set({ status: 'accepted' }).where(eq(invitation.id, inv.id));
    });

    if (currentOwnerRecord) {
      const pending = await this.db
        .select()
        .from(pendingAccountDeletion)
        .where(
          and(
            eq(pendingAccountDeletion.userId, currentOwnerRecord.userId),
            eq(pendingAccountDeletion.status, 'pending')
          )
        )
        .limit(1);

      const pendingRecord = pending[0];
      if (pendingRecord) {
        const remainingOwnerInvitations = await this.db
          .select()
          .from(invitation)
          .where(
            and(
              eq(invitation.email, pendingRecord.newOwnerEmail),
              eq(invitation.role, 'owner'),
              eq(invitation.status, 'pending')
            )
          );

        if (remainingOwnerInvitations.length === 0) {
          await this.db
            .update(pendingAccountDeletion)
            .set({ status: 'completed', updatedAt: new Date() })
            .where(eq(pendingAccountDeletion.id, pendingRecord.id));

          try {
            await auth.api.deleteUser({ body: { callbackURL: '/' }, headers: {} });
          } catch (error) {
            console.error('Failed to delete previous owner account:', error);
          }
        }
      }
    }

    return {
      success: true,
      message: 'Ownership transferred successfully',
      organizationId: inv.organizationId,
    };
  }
}
