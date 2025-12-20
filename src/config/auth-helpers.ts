import { inArray, isNotNull, or } from 'drizzle-orm';

import { db } from '../db';

export async function hasUserEverHadTrial(userId: string): Promise<boolean> {
  const userTrialSubscription = await db.query.subscription.findFirst({
    where: (s, { eq, and }) =>
      and(eq(s.referenceId, userId), or(isNotNull(s.trialStart), eq(s.status, 'trialing'))),
    columns: { id: true },
  });

  if (userTrialSubscription) {
    return true;
  }

  const orgMemberships = await db.query.member.findMany({
    where: (m, { eq }) => eq(m.userId, userId),
    columns: { organizationId: true },
  });

  if (orgMemberships.length === 0) {
    return false;
  }

  const orgIds = orgMemberships.map((m) => m.organizationId);
  const orgTrialSubscription = await db.query.subscription.findFirst({
    where: (s, { and, eq }) =>
      and(inArray(s.referenceId, orgIds), or(isNotNull(s.trialStart), eq(s.status, 'trialing'))),
    columns: { id: true },
  });

  return !!orgTrialSubscription;
}
