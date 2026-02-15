import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { account } from '../../../db/schema';
import { triggerConversionRunner } from '../../../lib/currency-conversion';
import { BadRequestException, UnauthorizedException } from '../../../lib/exceptions';
import { triggerPermissionChangedNotificationByUserId } from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireAuth } from '../../../middlewares/auth';
import {
  confirmTransferRoute,
  createCurrencyConversionRoute,
  deleteMemberRoute,
  getCurrencyConversionRoute,
  getEligibleOwnersRoute,
  getOrganizationStaffRoute,
  getOrganizationsRoute,
  inviteByCodeRoute,
  requestTransferOtpRoute,
} from './organizations.openapi';
import { OrganizationsService } from './organizations.service';

export const organizationsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const organizationsService = new OrganizationsService(db);

  app.use('*', requireAuth);

  app.openapi(getOrganizationsRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }

    const organizations = await organizationsService.getUserOrganizationsWithOwner(userId);

    return c.json(organizations, 200);
  });

  app.openapi(getOrganizationStaffRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }

    const staffQuery = c.req.valid('query');
    const staff = await organizationsService.getOrganizationStaff(organizationId, staffQuery);

    return c.json(staff, 200);
  });

  app.openapi(inviteByCodeRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    const body = c.req.valid('json');
    const result = await organizationsService.inviteByCode(userId, body);
    return c.json(result, 201);
  });

  app.openapi(deleteMemberRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    const { organizationId, memberId } = c.req.valid('param');
    const result = await organizationsService.deleteMember(organizationId, memberId, userId);
    await triggerPermissionChangedNotificationByUserId(db, result.removedUserId, organizationId);
    return c.json(result, 200);
  });

  app.openapi(getEligibleOwnersRoute, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }
    const result = await organizationsService.getEligibleOwners(organizationId, userId);
    return c.json(result, 200);
  });

  app.openapi(requestTransferOtpRoute, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }
    const { newOwnerId, password } = c.req.valid('json');

    const userAccount = await db
      .select({ password: account.password })
      .from(account)
      .where(eq(account.userId, userId))
      .limit(1);

    const accountData = userAccount[0];
    if (!accountData?.password) {
      throw new UnauthorizedException('Password verification not available');
    }

    const isPasswordValid = await Bun.password.verify(password, accountData.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid password');
    }

    const result = await organizationsService.requestTransferOtp(
      organizationId,
      userId,
      newOwnerId
    );
    return c.json(result, 200);
  });

  app.openapi(confirmTransferRoute, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }
    const { otp } = c.req.valid('json');
    const result = await organizationsService.confirmTransfer(organizationId, userId, otp);
    await triggerPermissionChangedNotificationByUserId(db, userId, organizationId);
    return c.json(result, 200);
  });

  app.openapi(createCurrencyConversionRoute, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }
    const body = c.req.valid('json');
    const result = await organizationsService.createCurrencyConversion(
      organizationId,
      userId,
      body
    );
    await triggerConversionRunner();
    return c.json(result, 201);
  });

  app.openapi(getCurrencyConversionRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }
    const { conversionId } = c.req.valid('param');
    const result = await organizationsService.getCurrencyConversion(organizationId, conversionId);
    return c.json(result, 200);
  });

  return app;
};
