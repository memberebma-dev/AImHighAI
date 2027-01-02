export type TierId = "free" | "site_build" | "review_growth" | "missed_call" | "local_seo" | "owner";

export interface TierEntitlements {
  tier: TierId;
  label: string;
  canRunPipeline: boolean;
  canUseOutreach: boolean;
  canUseInvoicing: boolean;
  canUseAnalytics: boolean;
  canUseAudits: boolean;
}

export type NavItemId =
  | "dashboard"
  | "analytics"
  | "leads"
  | "scores"
  | "assets"
  | "outreach"
  | "audits"
  | "invoices"
  | "reminders"
  | "affiliates"
  | "billing"
  | "logs"
  | "settings";

const TIER_MAP: Record<TierId, TierEntitlements> = {
  free: {
    tier: "free",
    label: "Free",
    canRunPipeline: false,
    canUseOutreach: false,
    canUseInvoicing: false,
    canUseAnalytics: false,
    canUseAudits: false,
  },
  site_build: {
    tier: "site_build",
    label: "Website + Monthly Care",
    canRunPipeline: true,
    canUseOutreach: false,
    canUseInvoicing: true,
    canUseAnalytics: true,
    canUseAudits: true,
  },
  review_growth: {
    tier: "review_growth",
    label: "Review Growth",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
    canUseAudits: true,
  },
  missed_call: {
    tier: "missed_call",
    label: "Missed-Call Text-Back",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
    canUseAudits: true,
  },
  local_seo: {
    tier: "local_seo",
    label: "Google Profile & Local SEO",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
    canUseAudits: true,
  },
  owner: {
    tier: "owner",
    label: "Platform Owner",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
    canUseAudits: true,
  },
};

export function getTierEntitlements(
  offerId?: string | null,
  opts?: { isOwner?: boolean; status?: string | null }
): TierEntitlements {
  if (opts?.isOwner) return TIER_MAP.owner;
  const status = opts?.status ?? "active";
  if (status !== "active" && status !== "trialing") return TIER_MAP.free;
  if (offerId && offerId in TIER_MAP && offerId !== "free" && offerId !== "owner") {
    return TIER_MAP[offerId as TierId];
  }
  return TIER_MAP.free;
}

export type EntitlementFlags = Pick<
  TierEntitlements,
  "canRunPipeline" | "canUseOutreach" | "canUseInvoicing" | "canUseAnalytics"
> & { canUseAudits?: boolean };

/**
 * Returns true if a sidebar navigation view is locked for the given entitlements.
 * Includes `audits` alongside pipeline, analytics, invoicing, and outreach views.
 */
export function isNavItemLocked(navId: string, entitlements?: EntitlementFlags | null): boolean {
  if (!entitlements) return false;
  switch (navId) {
    case "outreach":
      return !entitlements.canUseOutreach;
    case "analytics":
      return !entitlements.canUseAnalytics || !entitlements.canRunPipeline;
    case "audits":
      return !(entitlements.canUseAudits ?? entitlements.canRunPipeline) || !entitlements.canRunPipeline;
    case "invoices":
    case "reminders":
      return !entitlements.canUseInvoicing;
    case "leads":
    case "scores":
    case "assets":
      return !entitlements.canRunPipeline;
    default:
      return false;
  }
}

export function getNavLockTooltip(navId: string, entitlements?: EntitlementFlags | null): string | undefined {
  if (!isNavItemLocked(navId, entitlements)) return undefined;
  if (navId === "outreach") {
    return "Upgrade to Review Growth, Missed-Call Text-Back, or Local SEO to unlock Outreach";
  }
  return "Upgrade to a paid plan to unlock this feature";
}

export function canRunAgent(agentName: string, entitlements?: EntitlementFlags | null): boolean {
  if (!entitlements) return false;
  if (agentName === "Outreach") return entitlements.canUseOutreach;
  if (agentName === "Invoicing") return entitlements.canRunPipeline && entitlements.canUseInvoicing;
  return entitlements.canRunPipeline;
}
