export type TierId = "free" | "site_build" | "review_growth" | "missed_call" | "local_seo" | "owner";

export interface TierEntitlements {
  tier: TierId;
  label: string;
  canRunPipeline: boolean;
  canUseOutreach: boolean;
  canUseInvoicing: boolean;
  canUseAnalytics: boolean;
}

const TIER_MAP: Record<TierId, TierEntitlements> = {
  free: {
    tier: "free",
    label: "Free",
    canRunPipeline: false,
    canUseOutreach: false,
    canUseInvoicing: false,
    canUseAnalytics: false,
  },
  site_build: {
    tier: "site_build",
    label: "Website + Monthly Care",
    canRunPipeline: true,
    canUseOutreach: false,
    canUseInvoicing: true,
    canUseAnalytics: true,
  },
  review_growth: {
    tier: "review_growth",
    label: "Review Growth",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
  },
  missed_call: {
    tier: "missed_call",
    label: "Missed-Call Text-Back",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
  },
  local_seo: {
    tier: "local_seo",
    label: "Google Profile & Local SEO",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
  },
  owner: {
    tier: "owner",
    label: "Platform Owner",
    canRunPipeline: true,
    canUseOutreach: true,
    canUseInvoicing: true,
    canUseAnalytics: true,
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
