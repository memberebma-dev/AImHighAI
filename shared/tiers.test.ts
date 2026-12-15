import { test } from "node:test";
import assert from "node:assert/strict";
import { getTierEntitlements } from "./tiers.js";

test("free / unknown / inactive subscriptions resolve to free tier", () => {
  assert.equal(getTierEntitlements(null).tier, "free");
  assert.equal(getTierEntitlements(null).canRunPipeline, false);
  assert.equal(getTierEntitlements("unknown_plan").tier, "free");
  assert.equal(getTierEntitlements("local_seo", { status: "canceled" }).tier, "free");
  assert.equal(getTierEntitlements("review_growth", { status: "past_due" }).canUseOutreach, false);
});

test("site_build unlocks pipeline & invoicing but not outreach", () => {
  const e = getTierEntitlements("site_build", { status: "active" });
  assert.equal(e.tier, "site_build");
  assert.equal(e.canRunPipeline, true);
  assert.equal(e.canUseInvoicing, true);
  assert.equal(e.canUseAnalytics, true);
  assert.equal(e.canUseOutreach, false);
});

test("review_growth, missed_call, local_seo unlock full pipeline + outreach", () => {
  for (const id of ["review_growth", "missed_call", "local_seo"] as const) {
    const e = getTierEntitlements(id, { status: "active" });
    assert.equal(e.tier, id);
    assert.equal(e.canRunPipeline, true);
    assert.equal(e.canUseOutreach, true);
    assert.equal(e.canUseInvoicing, true);
    assert.equal(e.canUseAnalytics, true);
  }
});

test("owner override unlocks all capabilities", () => {
  const e = getTierEntitlements(null, { isOwner: true });
  assert.equal(e.tier, "owner");
  assert.equal(e.canRunPipeline, true);
  assert.equal(e.canUseOutreach, true);
});
