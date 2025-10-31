import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { createTestDb } from '../../../../tests/helpers/test-db';
import { createMockClinic, createMockUser } from '../../../../tests/helpers/test-utils';
import { branch, clinic, clinicMember, user } from '../../../db/schema';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';
import { BranchesService } from './branches.service';

describe('BranchesService', () => {
  const testDb = createTestDb();
  let service: BranchesService;
  let testUser: { id: string; name: string; email: string };
  let testClinic: { id: string; name: string; ownerId: string };

  beforeAll(async () => {
    service = new BranchesService(testDb.db);
  });

  beforeEach(async () => {
    await testDb.db.delete(branch);
    await testDb.db.delete(clinicMember);
    await testDb.db.delete(clinic);
    await testDb.db.delete(user);

    const mockUser = createMockUser();
    const [insertedUser] = await testDb.db.insert(user).values(mockUser).returning();
    testUser = insertedUser!;

    const mockClinic = createMockClinic(testUser.id);
    const [insertedClinic] = await testDb.db.insert(clinic).values(mockClinic).returning();
    testClinic = insertedClinic!;
  });

  afterAll(async () => {
    await testDb.db.delete(branch);
    await testDb.db.delete(clinicMember);
    await testDb.db.delete(clinic);
    await testDb.db.delete(user);
    await testDb.client.end();
  });

  describe('createBranch', () => {
    it('should create a new branch with all fields', async () => {
      const input = {
        name: 'Main Branch',
        code: 'MB001',
        phone: '+1234567890',
        email: 'main@example.com',
        address: '123 Main St',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'USA',
        isMain: true,
        isActive: true,
      };

      const result = await service.createBranch(testUser.id, testClinic.id, input);

      expect(result).toHaveProperty('id');
      expect(result.name).toBe(input.name);
      expect(result.code).toBe(input.code);
      expect(result.phone).toBe(input.phone);
      expect(result.email).toBe(input.email);
      expect(result.address).toBe(input.address);
      expect(result.city).toBe(input.city);
      expect(result.state).toBe(input.state);
      expect(result.postalCode).toBe(input.postalCode);
      expect(result.country).toBe(input.country);
      expect(result.isMain).toBe(true);
      expect(result.isActive).toBe(true);
      expect(result.clinicId).toBe(testClinic.id);
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
    });

    it('should create branch with minimal data', async () => {
      const input = {
        name: 'Simple Branch',
        code: 'SB001',
      };

      const result = await service.createBranch(testUser.id, testClinic.id, input);

      expect(result.name).toBe(input.name);
      expect(result.code).toBe(input.code);
      expect(result.phone).toBeNull();
      expect(result.email).toBeNull();
      expect(result.address).toBeNull();
      expect(result.isMain).toBe(false);
      expect(result.isActive).toBe(true);
    });

    it('should throw ForbiddenException when user does not have access to clinic', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();

      const input = { name: 'Branch', code: 'BR001' };

      let errorThrown = false;
      try {
        await service.createBranch(otherUser!.id, testClinic.id, input);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should throw ConflictException for duplicate branch name in same clinic', async () => {
      const input = { name: 'Duplicate Branch', code: 'DB001' };
      await service.createBranch(testUser.id, testClinic.id, input);

      let errorThrown = false;
      try {
        await service.createBranch(testUser.id, testClinic.id, {
          name: 'Duplicate Branch',
          code: 'DB002',
        });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should throw ConflictException for duplicate branch code in same clinic', async () => {
      const input = { name: 'Branch One', code: 'DUPCODE' };
      await service.createBranch(testUser.id, testClinic.id, input);

      let errorThrown = false;
      try {
        await service.createBranch(testUser.id, testClinic.id, {
          name: 'Branch Two',
          code: 'DUPCODE',
        });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should allow same branch name in different clinics', async () => {
      const mockClinic2 = createMockClinic(testUser.id);
      const [clinic2] = await testDb.db.insert(clinic).values(mockClinic2).returning();

      const input = { name: 'Same Name', code: 'CODE1' };
      const branch1 = await service.createBranch(testUser.id, testClinic.id, input);
      const branch2 = await service.createBranch(testUser.id, clinic2!.id, {
        name: 'Same Name',
        code: 'CODE2',
      });

      expect(branch1.name).toBe(branch2.name);
      expect(branch1.clinicId).not.toBe(branch2.clinicId);
    });
  });

  describe('getBranches', () => {
    it('should return empty array when clinic has no branches', async () => {
      const result = await service.getBranches(testUser.id, testClinic.id);

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
      expect(result.meta.page).toBe(1);
    });

    it('should return all branches for a clinic', async () => {
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 1',
        code: 'BR001',
      });
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 2',
        code: 'BR002',
      });

      const result = await service.getBranches(testUser.id, testClinic.id);

      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
    });

    it('should paginate results', async () => {
      for (let i = 1; i <= 5; i++) {
        await service.createBranch(testUser.id, testClinic.id, {
          name: `Branch ${i}`,
          code: `BR00${i}`,
        });
      }

      const page1 = await service.getBranches(testUser.id, testClinic.id, 1, 2);
      expect(page1.data).toHaveLength(2);
      expect(page1.meta.totalPages).toBe(3);
      expect(page1.meta.hasNextPage).toBe(true);

      const page2 = await service.getBranches(testUser.id, testClinic.id, 2, 2);
      expect(page2.data).toHaveLength(2);
      expect(page2.meta.hasNextPage).toBe(true);

      const page3 = await service.getBranches(testUser.id, testClinic.id, 3, 2);
      expect(page3.data).toHaveLength(1);
      expect(page3.meta.hasNextPage).toBe(false);
    });

    it('should throw ForbiddenException when user does not have access to clinic', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();

      let errorThrown = false;
      try {
        await service.getBranches(otherUser!.id, testClinic.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should only return branches for specified clinic', async () => {
      const mockClinic2 = createMockClinic(testUser.id);
      const [clinic2] = await testDb.db.insert(clinic).values(mockClinic2).returning();

      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Clinic 1 Branch',
        code: 'C1B001',
      });
      await service.createBranch(testUser.id, clinic2!.id, {
        name: 'Clinic 2 Branch',
        code: 'C2B001',
      });

      const result = await service.getBranches(testUser.id, testClinic.id);

      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.name).toBe('Clinic 1 Branch');
    });
  });

  describe('getBranch', () => {
    it('should throw NotFoundException for non-existent branch', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.getBranch(testUser.id, fakeId)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user does not have access', async () => {
      const mockOtherUser = createMockUser();
      const [otherUser] = await testDb.db.insert(user).values(mockOtherUser).returning();
      const mockOtherClinic = createMockClinic(otherUser!.id);
      const [otherClinic] = await testDb.db.insert(clinic).values(mockOtherClinic).returning();

      const createdBranch = await service.createBranch(otherUser!.id, otherClinic!.id, {
        name: 'Other Branch',
        code: 'OB001',
      });

      let errorThrown = false;
      try {
        await service.getBranch(testUser.id, createdBranch.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should return branch when user has access', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'My Branch',
        code: 'MB001',
      });

      const result = await service.getBranch(testUser.id, createdBranch.id);

      expect(result.id).toBe(createdBranch.id);
      expect(result.name).toBe('My Branch');
      expect(result.code).toBe('MB001');
      expect(result.clinicId).toBe(testClinic.id);
    });
  });

  describe('updateBranch', () => {
    it('should throw NotFoundException for non-existent branch', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.updateBranch(testUser.id, fakeId, { name: 'Updated' })).rejects.toThrow(
        NotFoundException
      );
    });

    it('should throw ForbiddenException when user is not clinic owner', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch',
        code: 'BR001',
      });

      const mockMemberUser = createMockUser();
      const [memberUser] = await testDb.db.insert(user).values(mockMemberUser).returning();
      await testDb.db.insert(clinicMember).values({
        clinicId: testClinic.id,
        userId: memberUser!.id,
        role: 'member',
      });

      let errorThrown = false;
      try {
        await service.updateBranch(memberUser!.id, createdBranch.id, { name: 'Hacked' });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should update branch when user is clinic owner', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Original Name',
        code: 'OR001',
      });

      const updated = await service.updateBranch(testUser.id, createdBranch.id, {
        name: 'Updated Name',
        city: 'New City',
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.city).toBe('New City');
      expect(updated.code).toBe('OR001');
      expect(updated.id).toBe(createdBranch.id);
    });

    it('should update only provided fields', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch',
        code: 'BR001',
        phone: '+1111111111',
        city: 'Original City',
      });

      const updated = await service.updateBranch(testUser.id, createdBranch.id, {
        name: 'New Name',
      });

      expect(updated.name).toBe('New Name');
      expect(updated.code).toBe('BR001');
      expect(updated.phone).toBe('+1111111111');
      expect(updated.city).toBe('Original City');
    });

    it('should throw ConflictException when updating to duplicate name', async () => {
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 1',
        code: 'BR001',
      });
      const branch2 = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 2',
        code: 'BR002',
      });

      let errorThrown = false;
      try {
        await service.updateBranch(testUser.id, branch2.id, { name: 'Branch 1' });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should throw ConflictException when updating to duplicate code', async () => {
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 1',
        code: 'DUPCODE',
      });
      const branch2 = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch 2',
        code: 'BR002',
      });

      let errorThrown = false;
      try {
        await service.updateBranch(testUser.id, branch2.id, { code: 'DUPCODE' });
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ConflictException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should update branch status flags', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch',
        code: 'BR001',
        isMain: false,
        isActive: true,
      });

      const updated = await service.updateBranch(testUser.id, createdBranch.id, {
        isMain: true,
        isActive: false,
      });

      expect(updated.isMain).toBe(true);
      expect(updated.isActive).toBe(false);
    });
  });

  describe('deleteBranch', () => {
    it('should throw NotFoundException for non-existent branch', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      await expect(service.deleteBranch(testUser.id, fakeId)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user is not clinic owner', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Branch',
        code: 'BR001',
      });

      const mockMemberUser = createMockUser();
      const [memberUser] = await testDb.db.insert(user).values(mockMemberUser).returning();
      await testDb.db.insert(clinicMember).values({
        clinicId: testClinic.id,
        userId: memberUser!.id,
        role: 'member',
      });

      let errorThrown = false;
      try {
        await service.deleteBranch(memberUser!.id, createdBranch.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(ForbiddenException);
      }
      expect(errorThrown).toBe(true);
    });

    it('should delete branch when user is clinic owner', async () => {
      const createdBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'To Delete',
        code: 'TD001',
      });

      await service.deleteBranch(testUser.id, createdBranch.id);

      const branches = await testDb.db.query.branch.findMany({
        where: (branches, { eq }) => eq(branches.id, createdBranch.id),
      });

      expect(branches).toHaveLength(0);
    });

    it('should throw BadRequestException when deleting the only main branch', async () => {
      const mainBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Main Branch',
        code: 'MB001',
        isMain: true,
      });

      let errorThrown = false;
      try {
        await service.deleteBranch(testUser.id, mainBranch.id);
      } catch (error) {
        errorThrown = true;
        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as Error).message).toContain('only main branch');
      }
      expect(errorThrown).toBe(true);
    });

    it('should allow deleting main branch when there are other main branches', async () => {
      const mainBranch1 = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Main Branch 1',
        code: 'MB001',
        isMain: true,
      });
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Main Branch 2',
        code: 'MB002',
        isMain: true,
      });

      await service.deleteBranch(testUser.id, mainBranch1.id);

      const branches = await testDb.db.query.branch.findMany({
        where: (branches, { eq }) => eq(branches.id, mainBranch1.id),
      });

      expect(branches).toHaveLength(0);
    });

    it('should allow deleting non-main branch', async () => {
      await service.createBranch(testUser.id, testClinic.id, {
        name: 'Main Branch',
        code: 'MB001',
        isMain: true,
      });
      const regularBranch = await service.createBranch(testUser.id, testClinic.id, {
        name: 'Regular Branch',
        code: 'RB001',
        isMain: false,
      });

      await service.deleteBranch(testUser.id, regularBranch.id);

      const branches = await testDb.db.query.branch.findMany({
        where: (branches, { eq }) => eq(branches.id, regularBranch.id),
      });

      expect(branches).toHaveLength(0);
    });
  });
});
