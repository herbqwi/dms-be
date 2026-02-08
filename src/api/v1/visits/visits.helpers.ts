import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { visit } from '../../../db/schema';
import { createAccessChecker } from '../../../lib/access-control';

const queryVisit = async (db: Database, visitId: string) => {
  const rows = await db
    .select({
      id: visit.id,
      organizationId: visit.organizationId,
    })
    .from(visit)
    .where(eq(visit.id, visitId))
    .limit(1);
  return rows[0];
};

export const checkVisitAccess = createAccessChecker('Visit', queryVisit);
