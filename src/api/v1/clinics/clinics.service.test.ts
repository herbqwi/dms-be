import { afterAll, beforeEach, describe, expect, it } from 'bun:test';

import { createTestDb } from '../../../../tests/helpers/test-db';
import { createMockUser } from '../../../../tests/helpers/test-utils';
import { clinic, clinicMember, user } from '../../../db/schema';
import { ConflictException, ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { ClinicsService } from './clinics.service';

describe('ClinicsService', () => {
  let testDb: ReturnType<typeof createTestDb>;
  let service: ClinicsService;
  let testUser: { id: string; name: string; email: string };

  beforeEach(async () => {
    testDb = createTestDb();
    service = new ClinicsService(testDb.db);

    await testDb.db.delete(clinicMember);
    await testDb.db.delete(clinic);
    await testDb.db.delete(user);

    const mockUser = createMockUser();
    const [insertedUser] = await testDb.db.insert(user).values(mockUser).returning();
    testUser = insertedUser!;
  });

  afterAll(async () => {
    await testDb.db.delete(clinicMember);
    await testDb.db.delete(clinic);
    await testDb.db.delete(user);
    await testDb.client.end();
  });

  describe('createClinic', () => {
    it('should create a new clinic', async () => {
      const input = {
        name: 'Test Clinic',
        description: 'A test clinic',
        phone: '+1234567890',
        address: '123 Test St',
        logo: 'https://example.com/logo.png',
      };

      const result = await service.createClinic(testUser.id, input);

      expect(result).toHaveProperty('id');
      expect(result.name).toBe(input.name);
      expect(result.description).toBe(input.description);
      expect(result.phone).toBe(input.phone);
      expect(result.address).toBe(input.address);
      expect(result.logo).toBe(input.logo);
      expect(result.ownerId).toBe(testUser.id);
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
    });

    it('should create clinic with minimal data', async () => {
      const input = {
        name: 'Minimal Clinic',
      };

      const result = await service.createClinic(testUser.id, input);

      expect(result.name).toBe(input.name);
      expect(result.description).toBeNull();
      expect(result.phone).toBeNull();
      expect(result.address).toBeNull();
      expect(result.logo).toBeNull();
    });

    it('should throw ConflictException for duplicate clinic name', async () => {
      const input = { name: 'Duplicate Clinic' };

      await service.createClinic(testUser.id, input);

      let errorThrown = false;
      try {
        await service.createClinic(testUser.id, input);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });
  });

  describe('getClinics', () => {
    it('should return empty array when user has no clinics', async () => {
      const result = await service.getClinics(testUser.id);

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
      expect(result.meta.page).toBe(1);
    });

    it('should return owned clinics', async () => {
      await service.createClinic(testUser.id, { name: 'Clinic 1' });
      await service.createClinic(testUser.id, { name: 'Clinic 2' });

      const result = await service.getClinics(testUser.id);

      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
      expect(result.data[0]?.name).toBe('Clinic 1');
      expect(result.data[1]?.name).toBe('Clinic 2');
    });

    it('should paginate results', async () => {
      for (let i = 1; i <= 5; i++) {
        await service.createClinic(testUser.id, { name: `Clinic ${i}` });
      }

      const page1 = await service.getClinics(testUser.id, 1, 2);
      expect(page1.data).toHaveLength(2);
      expect(page1.meta.totalPages).toBe(3);
      expect(page1.meta.hasNextPage).toBe(true);

      const page2 = await service.getClinics(testUser.id, 2, 2);
      expect(page2.data).toHaveLength(2);
      expect(page2.meta.hasNextPage).toBe(true);

      const page3 = await service.getClinics(testUser.id, 3, 2);
      expect(page3.data).toHaveLength(1);
      expect(page3.meta.hasNextPage).toBe(false);
    });
  });

  describe('getClinic', () => {
    it('should throw NotFoundException for non-existent clinic', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.getClinic(testUser.id, fakeId)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user does not have access', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();
      const createdClinic = await service.createClinic(otherUser!.id, { name: 'Other Clinic' });

      let errorThrown = false;
      try {
        await service.getClinic(testUser.id, createdClinic.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should return clinic when user is owner', async () => {
      const createdClinic = await service.createClinic(testUser.id, { name: 'My Clinic' });

      const result = await service.getClinic(testUser.id, createdClinic.id);

      expect(result.id).toBe(createdClinic.id);
      expect(result.name).toBe('My Clinic');
      expect(result.ownerId).toBe(testUser.id);
    });
  });

  describe('updateClinic', () => {
    it('should throw NotFoundException for non-existent clinic', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.updateClinic(testUser.id, fakeId, { name: 'Updated' })).rejects.toThrow(
        NotFoundException
      );
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();
      const createdClinic = await service.createClinic(otherUser!.id, { name: 'Other Clinic' });

      let errorThrown = false;
      try {
        await service.updateClinic(testUser.id, createdClinic.id, { name: 'Hacked' });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should update clinic when user is owner', async () => {
      const createdClinic = await service.createClinic(testUser.id, { name: 'Original Name' });

      const updated = await service.updateClinic(testUser.id, createdClinic.id, {
        name: 'Updated Name',
        description: 'New description',
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.description).toBe('New description');
      expect(updated.id).toBe(createdClinic.id);
    });

    it('should update only provided fields', async () => {
      const createdClinic = await service.createClinic(testUser.id, {
        name: 'Clinic',
        description: 'Original description',
        phone: '+1111111111',
      });

      const updated = await service.updateClinic(testUser.id, createdClinic.id, {
        name: 'New Name',
      });

      expect(updated.name).toBe('New Name');
      expect(updated.description).toBe('Original description');
      expect(updated.phone).toBe('+1111111111');
    });

    it('should throw ConflictException when updating to duplicate name', async () => {
      await service.createClinic(testUser.id, { name: 'Clinic 1' });
      const clinic2 = await service.createClinic(testUser.id, { name: 'Clinic 2' });

      let errorThrown = false;
      try {
        await service.updateClinic(testUser.id, clinic2.id, { name: 'Clinic 1' });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });
  });

  describe('deleteClinic', () => {
    it('should throw NotFoundException for non-existent clinic', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.deleteClinic(testUser.id, fakeId)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();
      const createdClinic = await service.createClinic(otherUser!.id, { name: 'Other Clinic' });

      let errorThrown = false;
      try {
        await service.deleteClinic(testUser.id, createdClinic.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should delete clinic when user is owner', async () => {
      const createdClinic = await service.createClinic(testUser.id, { name: 'To Delete' });

      await service.deleteClinic(testUser.id, createdClinic.id);

      const clinics = await testDb.db.query.clinic.findMany({
        where: (clinics, { eq }) => eq(clinics.id, createdClinic.id),
      });

      expect(clinics).toHaveLength(0);
    });

    it('should cascade delete clinic members', async () => {
      const createdClinic = await service.createClinic(testUser.id, { name: 'To Delete' });

      const mockMemberUser = createMockUser();
      const [memberUser] = await testDb.db.insert(user).values(mockMemberUser).returning();
      await testDb.db.insert(clinicMember).values({
        clinicId: createdClinic.id,
        userId: memberUser!.id,
        role: 'member',
      });

      await service.deleteClinic(testUser.id, createdClinic.id);

      const members = await testDb.db.query.clinicMember.findMany({
        where: (members, { eq }) => eq(members.clinicId, createdClinic.id),
      });

      expect(members).toHaveLength(0);
    });
  });
});
