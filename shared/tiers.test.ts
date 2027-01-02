import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getTierEntitlements,
  isNavItemLocked,
  getNavLockTooltip,
  canRunAgent,
} from "./tiers.js";

test("free / unknown / inactive subscriptions resolve to free tier", () => {
  const free = getTierEntitlements(null);
  assert.equal(free.tier, "free");
  assert.equal(free.canRunPipeline, false);
  assert.equal(free.canUseOutreach, false);
  assert.equal(free.canUseInvoicing, false);
  assert.equal(free.canUseAnalytics, false);
  assert.equal(free.canUseAudits, false);
  assert.equal(getTierEntitlements("unknown_plan").tier, "free");
  assert.equal(getTierEntitlements("local_seo", { status: "canceled" }).tier, "free");
  assert.equal(getTierEntitlements("review_growth", { status: "past_due" }).canUseOutreach, false);
});

test("site_build unlocks pipeline, audits, analytics & invoicing but not outreach", () => {
  const e = getTierEntitlements("site_build", { status: "active" });
  assert.equal(e.tier, "site_build");
  assert.equal(e.canRunPipeline, true);
  assert.equal(e.canUseInvoicing, true);
  assert.equal(e.canUseAnalytics, true);
  assert.equal(e.canUseAudits, true);
  assert.equal(e.canUseOutreach, false);
});

test("review_growth, missed_call, local_seo unlock full pipeline, audits & outreach", () => {
  for (const id of ["review_growth", "missed_call", "local_seo"] as const) {
    const e = getTierEntitlements(id, { status: "active" });
    assert.equal(e.tier, id);
    assert.equal(e.canRunPipeline, true);
    assert.equal(e.canUseOutreach, true);
    assert.equal(e.canUseInvoicing, true);
    assert.equal(e.canUseAnalytics, true);
    assert.equal(e.canUseAudits, true);
  }
});

test("owner override unlocks all capabilities", () => {
  const e = getTierEntitlements(null, { isOwner: true });
  assert.equal(e.tier, "owner");
  assert.equal(e.canRunPipeline, true);
  assert.equal(e.canUseOutreach, true);
  assert.equal(e.canUseInvoicing, true);
  assert.equal(e.canUseAnalytics, true);
  assert.equal(e.canUseAudits, true);
});

test("isNavItemLocked enforces all nav/feature locks including audits", () => {
  const free = getTierEntitlements(null);
  const siteBuild = getTierEntitlements("site_build", { status: "active" });
  const reviewGrowth = getTierEntitlements("review_growth", { status: "active" });
  const owner = getTierEntitlements(null, { isOwner: true });

  const alwaysOpen = ["dashboard", "logs", "settings"];
  const paidOnly = ["analytics", "leads", "scores", "assets", "audits", "invoices", "reminders"];

  for (const nav of alwaysOpen) {
    assert.equal(isNavItemLocked(nav, free), false, `${nav} should be open on free`);
    assert.equal(isNavItemLocked(nav, siteBuild), false, `${nav} should be open on site_build`);
    assert.equal(isNavItemLocked(nav, reviewGrowth), false, `${nav} should be open on review_growth`);
    assert.equal(isNavItemLocked(nav, owner), false, `${nav} should be open for owner`);
  }

  for (const nav of paidOnly) {
    assert.equal(isNavItemLocked(nav, free), true, `${nav} should be locked on free`);
    assert.equal(isNavItemLocked(nav, siteBuild), false, `${nav} should be unlocked on site_build`);
    assert.equal(isNavItemLocked(nav, reviewGrowth), false, `${nav} should be unlocked on review_growth`);
    assert.equal(isNavItemLocked(nav, owner), false, `${nav} should be unlocked for owner`);
  }

  // Outreach is locked on free and site_build, unlocked on review_growth+ and owner
  assert.equal(isNavItemLocked("outreach", free), true);
  assert.equal(isNavItemLocked("outreach", siteBuild), true);
  assert.equal(isNavItemLocked("outreach", reviewGrowth), false);
  assert.equal(isNavItemLocked("outreach", owner), false);

  // Undefined entitlements does not falsely lock while loading
  assert.equal(isNavItemLocked("audits", null), false);
});

test("getNavLockTooltip returns upgrade cues only when locked", () => {
  const free = getTierEntitlements(null);
  const siteBuild = getTierEntitlements("site_build", { status: "active" });

  assert.equal(getNavLockTooltip("dashboard", free), undefined);
  assert.match(getNavLockTooltip("audits", free) || "", /Upgrade/i);
  assert.match(getNavLockTooltip("outreach", siteBuild) || "", /Review Growth/i);
  assert.equal(getNavLockTooltip("audits", siteBuild), undefined);
});

test("canRunAgent enforces pipeline, invoicing, and outreach tiers", () => {
  const free = getTierEntitlements(null);
  const siteBuild = getTierEntitlements("site_build", { status: "active" });
  const missedCall = getTierEntitlements("missed_call", { status: "active" });

  assert.equal(canRunAgent("Scoring", free), false);
  assert.equal(canRunAgent("Asset Generation", free), false);
  assert.equal(canRunAgent("Outreach", free), false);
  assert.equal(canRunAgent("Invoicing", free), false);

  assert.equal(canRunAgent("Scoring", siteBuild), true);
  assert.equal(canRunAgent("Asset Generation", siteBuild), true);
  assert.equal(canRunAgent("Invoicing", siteBuild), true);
  assert.equal(canRunAgent("Outreach", siteBuild), false);

  assert.equal(canRunAgent("Scoring", missedCall), true);
  assert.equal(canRunAgent("Asset Generation", missedCall), true);
  assert.equal(canRunAgent("Invoicing", missedCall), true);
  assert.equal(canRunAgent("Outreach", missedCall), true);
});
