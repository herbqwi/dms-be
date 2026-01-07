import { and, count, eq, gte, lt, or } from 'drizzle-orm';

import { SUBSCRIPTION } from '../config/constants';
import type { Database } from '../db';
import { appointment, branch, dentist, member, patient, subscription } from '../db/schema';
import { ensureOrganizationAccess } from './access-control';
import { ForbiddenException } from './exceptions';

export { ensureOrganizationAccess };

const GRACE_PERIOD_MS = SUBSCRIPTION.GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

export type SubscriptionPlan = keyof typeof SUBSCRIPTION.LIMITS;

export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid'
  | 'paused'
  | 'none';

export interface SubscriptionLimits {
  maxBranches: number;
  maxDentists: number;
  maxPatients: number;
  maxAppointmentsPerMonth: number;
  maxStorageMb: number;
  maxTeamMembers: number;
}

export interface CurrentUsage {
  branches: number;
  dentists: number;
  patients: number;
  appointmentsThisMonth: number;
  teamMembers: number;
}

export interface SubscriptionInfo {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  limits: SubscriptionLimits;
  usage: CurrentUsage;
  trialEnd?: Date | null;
  periodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
  stripeSubscriptionId?: string | null;
  isTrialExpired: boolean;
  isInGracePeriod: boolean;
  gracePeriodEnd?: Date | null;
  hasAccess: boolean;
}

export interface SubscriptionRecord {
  id: string;
  plan: string;
  status: string;
  trialEnd: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean | null;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
}

const getPlanLimits = (planName: string): SubscriptionLimits => {
  const normalizedPlan = planName.toUpperCase() as SubscriptionPlan;
  return SUBSCRIPTION.LIMITS[normalizedPlan] || SUBSCRIPTION.LIMITS.STARTER;
};

const isUnlimited = (limit: number): boolean => limit === -1;

const getMonthDateRange = (): { start: Date; end: Date } => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { start, end };
};

const hasActiveSubscription = (
  status: SubscriptionStatus,
  periodEnd: Date | null = null
): boolean => {
  if (status === 'active' || status === 'trialing') {
    return true;
  }

  if (status === 'past_due' && periodEnd) {
    const graceEndDate = new Date(periodEnd.getTime() + GRACE_PERIOD_MS);
    return new Date() < graceEndDate;
  }

  return false;
};

const isTrialExpired = (status: SubscriptionStatus, trialEnd: Date | null): boolean => {
  if (status !== 'trialing' || !trialEnd) return false;
  return new Date() > trialEnd;
};

const isInGracePeriod = (status: SubscriptionStatus, periodEnd: Date | null): boolean => {
  if (status !== 'past_due' || !periodEnd) return false;
  const graceEndDate = new Date(periodEnd.getTime() + GRACE_PERIOD_MS);
  return new Date() < graceEndDate;
};

const getGracePeriodEnd = (status: SubscriptionStatus, periodEnd: Date | null): Date | null => {
  if (status !== 'past_due' || !periodEnd) return null;
  return new Date(periodEnd.getTime() + GRACE_PERIOD_MS);
};

export type LimitType = 'branches' | 'dentists' | 'patients' | 'appointments' | 'teamMembers';

const LIMIT_CONFIG: Record<
  LimitType,
  { limitKey: keyof SubscriptionLimits; usageKey: keyof CurrentUsage; message: string }
> = {
  branches: {
    limitKey: 'maxBranches',
    usageKey: 'branches',
    message:
      'Branch limit reached for your subscription plan. Please upgrade to add more branches.',
  },
  dentists: {
    limitKey: 'maxDentists',
    usageKey: 'dentists',
    message:
      'Dentist limit reached for your subscription plan. Please upgrade to add more dentists.',
  },
  patients: {
    limitKey: 'maxPatients',
    usageKey: 'patients',
    message:
      'Patient limit reached for your subscription plan. Please upgrade to add more patients.',
  },
  appointments: {
    limitKey: 'maxAppointmentsPerMonth',
    usageKey: 'appointmentsThisMonth',
    message:
      'Monthly appointment limit reached for your subscription plan. Please upgrade or wait until next month.',
  },
  teamMembers: {
    limitKey: 'maxTeamMembers',
    usageKey: 'teamMembers',
    message:
      'Team member limit reached for your subscription plan. Please upgrade to add more members.',
  },
};

export const getActiveSubscription = async (
  db: Database,
  organizationId: string
): Promise<SubscriptionRecord | null> => {
  const subscriptionColumns = {
    id: true,
    plan: true,
    status: true,
    trialEnd: true,
    periodEnd: true,
    cancelAtPeriodEnd: true,
    stripeSubscriptionId: true,
    stripeCustomerId: true,
  } as const;

  const activeSubscription = await db.query.subscription.findFirst({
    where: and(
      eq(subscription.referenceId, organizationId),
      eq(subscription.status, 'active')
    ),
    columns: subscriptionColumns,
    orderBy: (sub, { desc }) => [desc(sub.createdAt)],
  });

  if (activeSubscription) return activeSubscription;

  const trialingSubscription = await db.query.subscription.findFirst({
    where: and(
      eq(subscription.referenceId, organizationId),
      eq(subscription.status, 'trialing')
    ),
    columns: subscriptionColumns,
    orderBy: (sub, { desc }) => [desc(sub.createdAt)],
  });

  if (trialingSubscription) return trialingSubscription;

  const anySubscription = await db.query.subscription.findFirst({
    where: eq(subscription.referenceId, organizationId),
    columns: subscriptionColumns,
    orderBy: (sub, { desc }) => [desc(sub.createdAt)],
  });

  return anySubscription || null;
};

export const getCurrentUsage = async (
  db: Database,
  organizationId: string
): Promise<CurrentUsage> => {
  const { start, end } = getMonthDateRange();

  const [branchCount, dentistCount, patientCount, appointmentCount, memberCount] =
    await Promise.all([
      db.select({ count: count() }).from(branch).where(eq(branch.organizationId, organizationId)),
      db.select({ count: count() }).from(dentist).where(eq(dentist.organizationId, organizationId)),
      db.select({ count: count() }).from(patient).where(eq(patient.organizationId, organizationId)),
      db
        .select({ count: count() })
        .from(appointment)
        .where(
          and(
            eq(appointment.organizationId, organizationId),
            gte(appointment.startTime, start),
            lt(appointment.startTime, end)
          )
        ),
      db.select({ count: count() }).from(member).where(eq(member.organizationId, organizationId)),
    ]);

  return {
    branches: branchCount[0]?.count ?? 0,
    dentists: dentistCount[0]?.count ?? 0,
    patients: patientCount[0]?.count ?? 0,
    appointmentsThisMonth: appointmentCount[0]?.count ?? 0,
    teamMembers: memberCount[0]?.count ?? 0,
  };
};

export const getSubscriptionInfo = async (
  db: Database,
  organizationId: string
): Promise<SubscriptionInfo> => {
  const sub = await getActiveSubscription(db, organizationId);
  const plan = (sub?.plan?.toUpperCase() || 'STARTER') as SubscriptionPlan;
  const status = (sub?.status || 'none') as SubscriptionStatus;
  const trialEnd = sub?.trialEnd || null;
  const periodEnd = sub?.periodEnd || null;
  const limits = getPlanLimits(plan);
  const usage = await getCurrentUsage(db, organizationId);

  const trialExpired = isTrialExpired(status, trialEnd);
  const inGracePeriod = isInGracePeriod(status, periodEnd);
  const gracePeriodEnd = getGracePeriodEnd(status, periodEnd);
  const hasAccess = hasActiveSubscription(status, periodEnd) && !trialExpired;

  return {
    plan,
    status,
    limits,
    usage,
    trialEnd,
    periodEnd,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    stripeSubscriptionId: sub?.stripeSubscriptionId,
    isTrialExpired: trialExpired,
    isInGracePeriod: inGracePeriod,
    gracePeriodEnd,
    hasAccess,
  };
};

const validateSubscriptionAccess = (subscriptionInfo: SubscriptionInfo): void => {
  if (subscriptionInfo.status === 'none') {
    throw new ForbiddenException(
      'No active subscription found. Please start a free trial or subscribe to a plan.',
      {
        code: 'NO_SUBSCRIPTION',
        status: subscriptionInfo.status,
      }
    );
  }

  if (subscriptionInfo.isTrialExpired) {
    throw new ForbiddenException(
      'Your free trial has expired. Please subscribe to continue using the service.',
      {
        code: 'TRIAL_EXPIRED',
        status: subscriptionInfo.status,
        trialEnd: subscriptionInfo.trialEnd,
      }
    );
  }

  if (!subscriptionInfo.hasAccess) {
    throw new ForbiddenException(
      'Your subscription is not active. Please renew your subscription to continue.',
      {
        code: 'SUBSCRIPTION_INACTIVE',
        status: subscriptionInfo.status,
      }
    );
  }
};

const validateSubscriptionLimit = (
  subscriptionInfo: SubscriptionInfo,
  limitType: LimitType
): void => {
  const config = LIMIT_CONFIG[limitType];
  const limit = subscriptionInfo.limits[config.limitKey];
  const currentUsage = subscriptionInfo.usage[config.usageKey];

  if (!isUnlimited(limit) && currentUsage >= limit) {
    throw new ForbiddenException(config.message, {
      code: 'SUBSCRIPTION_LIMIT_REACHED',
      limitType,
      currentUsage,
      limit,
      plan: subscriptionInfo.plan,
    });
  }
};

export type SubscriptionCache = Map<string, SubscriptionInfo>;

export const createSubscriptionCache = (): SubscriptionCache => new Map();

export const getSubscriptionInfoCached = async (
  db: Database,
  organizationId: string,
  cache?: SubscriptionCache
): Promise<SubscriptionInfo> => {
  if (cache) {
    const cached = cache.get(organizationId);
    if (cached) {
      return cached;
    }
  }

  const info = await getSubscriptionInfo(db, organizationId);

  if (cache) {
    cache.set(organizationId, info);
  }

  return info;
};

export const checkSubscriptionAccess = async (
  db: Database,
  organizationId: string,
  cache?: SubscriptionCache
): Promise<void> => {
  const subscriptionInfo = await getSubscriptionInfoCached(db, organizationId, cache);
  validateSubscriptionAccess(subscriptionInfo);
};

export const checkSubscriptionLimit = async (
  db: Database,
  organizationId: string,
  limitType: LimitType,
  cache?: SubscriptionCache
): Promise<void> => {
  const subscriptionInfo = await getSubscriptionInfoCached(db, organizationId, cache);
  validateSubscriptionAccess(subscriptionInfo);
  validateSubscriptionLimit(subscriptionInfo, limitType);
};

export const checkMultipleSubscriptionLimits = async (
  db: Database,
  organizationId: string,
  limitTypes: LimitType[],
  cache?: SubscriptionCache
): Promise<void> => {
  const subscriptionInfo = await getSubscriptionInfoCached(db, organizationId, cache);
  validateSubscriptionAccess(subscriptionInfo);

  for (const limitType of limitTypes) {
    validateSubscriptionLimit(subscriptionInfo, limitType);
  }
};

export const getRemainingQuota = async (
  db: Database,
  organizationId: string,
  limitType: LimitType,
  cache?: SubscriptionCache
): Promise<{ remaining: number; limit: number; used: number; unlimited: boolean }> => {
  const config = LIMIT_CONFIG[limitType];
  const subscriptionInfo = await getSubscriptionInfoCached(db, organizationId, cache);
  const limit = subscriptionInfo.limits[config.limitKey];
  const used = subscriptionInfo.usage[config.usageKey];

  if (isUnlimited(limit)) {
    return { remaining: -1, limit: -1, used, unlimited: true };
  }

  return {
    remaining: Math.max(0, limit - used),
    limit,
    used,
    unlimited: false,
  };
};
