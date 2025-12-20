import { SUBSCRIPTION } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  getSubscriptionInfoCached,
  type SubscriptionCache,
  type SubscriptionInfo,
} from '../../../lib/subscription-limits';
import { ensureOrganizationAccess } from './subscription.helpers';
import type { PlansResponse, SubscriptionInfoResponse, UsageResponse } from './subscription.schema';

export class SubscriptionService {
  constructor(private db: Database) {}

  async getSubscription(
    activeOrganizationId: string | null,
    cache?: SubscriptionCache
  ): Promise<SubscriptionInfoResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const info = await getSubscriptionInfoCached(this.db, organizationId, cache);

    return this.serializeSubscriptionInfo(info);
  }

  async getUsage(
    activeOrganizationId: string | null,
    cache?: SubscriptionCache
  ): Promise<UsageResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const info = await getSubscriptionInfoCached(this.db, organizationId, cache);

    return {
      branches: this.calculateUsageDetail(info.usage.branches, info.limits.maxBranches),
      dentists: this.calculateUsageDetail(info.usage.dentists, info.limits.maxDentists),
      patients: this.calculateUsageDetail(info.usage.patients, info.limits.maxPatients),
      appointmentsThisMonth: this.calculateUsageDetail(
        info.usage.appointmentsThisMonth,
        info.limits.maxAppointmentsPerMonth
      ),
      teamMembers: this.calculateUsageDetail(info.usage.teamMembers, info.limits.maxTeamMembers),
    };
  }

  async getPlans(
    activeOrganizationId: string | null,
    cache?: SubscriptionCache
  ): Promise<PlansResponse> {
    const info = activeOrganizationId
      ? await getSubscriptionInfoCached(this.db, activeOrganizationId, cache)
      : null;

    const plans = Object.entries(SUBSCRIPTION.LIMITS).map(([key, limits]) => ({
      id: SUBSCRIPTION.PLANS[key as keyof typeof SUBSCRIPTION.PLANS],
      name: this.formatPlanName(key),
      limits,
    }));

    return {
      plans,
      currentPlan: info?.plan || null,
    };
  }

  private serializeSubscriptionInfo(info: SubscriptionInfo): SubscriptionInfoResponse {
    return {
      plan: info.plan,
      status: info.status,
      limits: info.limits,
      usage: info.usage,
      trialEnd: info.trialEnd?.toISOString() || null,
      periodEnd: info.periodEnd?.toISOString() || null,
      cancelAtPeriodEnd: info.cancelAtPeriodEnd || false,
      stripeSubscriptionId: info.stripeSubscriptionId,
      isTrialExpired: info.isTrialExpired,
      isInGracePeriod: info.isInGracePeriod,
      gracePeriodEnd: info.gracePeriodEnd?.toISOString() || null,
      hasAccess: info.hasAccess,
    };
  }

  private calculateUsageDetail(
    used: number,
    limit: number
  ): { used: number; limit: number; remaining: number; unlimited: boolean; percentUsed: number } {
    const unlimited = limit === -1;
    const remaining = unlimited ? -1 : Math.max(0, limit - used);
    const percentUsed = unlimited ? 0 : Math.round((used / limit) * 10000) / 100;

    return {
      used,
      limit,
      remaining,
      unlimited,
      percentUsed,
    };
  }

  private formatPlanName(planKey: string): string {
    return planKey.charAt(0) + planKey.slice(1).toLowerCase();
  }
}
