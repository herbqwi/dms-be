import { eq, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { member, organization, user } from '../../../db/schema';
import type { OrganizationWithOwner } from './organizations.schema';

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
}
