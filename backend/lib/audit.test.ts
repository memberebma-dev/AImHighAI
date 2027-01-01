import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAudit, sameBusiness, auditHtml } from "./audit.js";
import type { PlaceResult } from "./maps.js";

const place = (companyName: string, reviewCount: number, rating = 4.6, website = "https://example.com", open24h = false): PlaceResult =>
  ({ companyName, reviewCount, rating, website, open24h, phone: "", address: "", placeId: companyName });

const BANNED_HYPE = /\b(supercharge|unleash|ai-powered|seamless|10x)\b/i;
const VALID_PREFIXES = ["Critical.", "Careful.", "Watch.", "Note."];

test("sameBusiness ignores case, punctuation and LLC", () => {
  assert.equal(sameBusiness("Joe's Plumbing LLC", "joes plumbing"), true);
  assert.equal(sameBusiness("Joe's Plumbing", "Ace Rooter"), false);
  assert.equal(sameBusiness("Roto-Rooter Plumbing & Water Cleanup", "Roto-Rooter of Hattiesburg"), true);
  assert.equal(sameBusiness("Pierce Plumbing", "Pierce Plumbing Heating & Air"), true);
  assert.equal(sameBusiness("Smith Plumbing", "Jones Plumbing"), false);
  assert.equal(sameBusiness("Plumbing", "Jones Plumbing"), false);
});

test("not found on Maps -> score 0, site-build offer, claim-profile fix first", () => {
  const r = buildAudit("Ghost Plumbing", "Hattiesburg, MS", null, [place("Big Co", 300)]);
  assert.equal(r.found, false);
  assert.equal(r.score, 0);
  assert.equal(r.offer?.id, "site_build");
  assert.match(r.topFixes[0], /Google Business Profile/);
  assert.equal(r.competitors[0].name, "Big Co");
});

test("few reviews and no website -> bad findings, fixes ordered worst first", () => {
  const market = [place("Big Co", 300), place("Mid Co", 120), place("Small Co", 80), place("Joe's Plumbing", 6, 4.8, "")];
  const r = buildAudit("Joes Plumbing", "Hattiesburg, MS", market[3], market);
  assert.equal(r.found, true);
  assert.equal(r.findings.find((f) => f.area === "reviews")?.severity, "bad");
  assert.equal(r.findings.find((f) => f.area === "website")?.severity, "bad");
  assert.equal(r.offer?.id, "site_build");
  assert.equal(r.topFixes.length, 3);
  assert.equal(r.competitors.length, 3);
  assert.ok(!r.competitors.some((c) => c.name === "Joe's Plumbing"));
  assert.ok(r.score < 50, `score ${r.score} should be low`);
});

test("top-ranked business with strong reviews scores high", () => {
  const market = [place("Joe's Plumbing", 400, 4.9), place("Mid Co", 120), place("Small Co", 80)];
  const r = buildAudit("Joe's Plumbing", "X", market[0], market);
  assert.equal(r.findings.find((f) => f.area === "maps")?.severity, "good");
  assert.equal(r.findings.find((f) => f.area === "reviews")?.severity, "good");
  assert.ok(r.score >= 75, `score ${r.score} should be high`);
});

test("auditHtml escapes business names", () => {
  const r = buildAudit("<script>", "X", null, []);
  assert.ok(!auditHtml(r, "https://s").includes("<script>"));
});

test("every finding uses consequence-first phrasing with valid severity prefix and zero banned hype words", () => {
  const market = [
    place("Big Co", 300, 4.8, "https://bigco.com", false),
    place("Mid Co", 120, 4.7, "https://midco.com", false),
    place("Small Co", 80, 4.6, "https://smallco.com", false),
    place("Weak Shop", 5, 3.8, "", true),
  ];

  const reports = [
    buildAudit("Ghost Shop", "Hattiesburg, MS", null, market),
    buildAudit("Weak Shop", "Hattiesburg, MS", market[3], market),
    buildAudit("Big Co", "Hattiesburg, MS", market[0], market),
  ];

  for (const r of reports) {
    assert.ok(r.headline.length > 10, "headline should be populated");
    assert.equal(BANNED_HYPE.test(r.headline), false, `headline has banned hype: ${r.headline}`);
    for (const f of r.findings) {
      assert.ok(VALID_PREFIXES.includes(f.severityLabel), `invalid severityLabel: ${f.severityLabel}`);
      assert.ok(f.consequence.startsWith(f.severityLabel), `consequence must start with ${f.severityLabel}: ${f.consequence}`);
      assert.equal(BANNED_HYPE.test(f.consequence), false, `consequence has banned hype: ${f.consequence}`);
      if (f.severity !== "good") {
        assert.match(f.consequence, /(money|revenue|calls|jobs|trust)/i, `risk/gap must name business cost: ${f.consequence}`);
      }
    }
  }
});

test("estimatedMonthlyLoss computes transparent conservative ranges that scale with severity", () => {
  const market = [
    place("Leader Plumbing", 400, 4.9, "https://leader.com", false),
    place("Mid Co", 150, 4.7, "https://mid.com", false),
    place("Small Co", 90, 4.6, "https://small.com", false),
    place("Struggling Plumbing", 4, 3.7, "", true),
  ];

  const notFound = buildAudit("Missing Shop", "Hattiesburg, MS", null, market);
  const weak = buildAudit("Struggling Plumbing", "Hattiesburg, MS", market[3], market);
  const strong = buildAudit("Leader Plumbing", "Hattiesburg, MS", market[0], market);

  for (const r of [notFound, weak, strong]) {
    const loss = r.estimatedMonthlyLoss;
    assert.equal(loss.currency, "USD");
    assert.ok(loss.low > 0 && loss.high >= loss.low, `invalid range ${loss.low}-${loss.high}`);
    assert.ok(loss.avgJobValue > 0 && loss.avgJobValue <= 500, "job value assumption must stay conservative");
    assert.ok(loss.assumptions.length >= 2, "assumptions must be transparent");
    assert.equal(BANNED_HYPE.test(loss.summary), false, "loss summary must not use hype words");
  }

  assert.ok(weak.estimatedMonthlyLoss.low > strong.estimatedMonthlyLoss.low, "weak profile should leak more than strong profile");
  assert.ok(notFound.estimatedMonthlyLoss.low > strong.estimatedMonthlyLoss.low, "invisible profile should leak more than strong profile");
  assert.match(auditHtml(weak, "https://www.aimhighai.io"), /Estimated Monthly Leak/);
});
