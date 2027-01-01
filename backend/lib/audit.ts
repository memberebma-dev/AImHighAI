// Lead Leak Audit: turns real Google Maps data for one business (and its local
// competitors) into a consequence-first plain-English report with a score,
// conservative monthly leak estimate, and the top 3 fixes.
import { matchOffer, isFreeOrMissingWebsite, type Offer } from "./offers.js";
import { placeFromTregRow, type PlaceResult } from "./maps.js";

export type Severity = "good" | "warn" | "bad";
export type SeverityPrefix = "Critical." | "Careful." | "Watch." | "Note.";

export interface AuditFinding {
  area: "maps" | "reviews" | "website" | "missed_calls";
  severity: Severity;
  severityLabel: SeverityPrefix;
  headline: string;
  detail: string;
  consequence: string;
  fix?: string;
}

export interface EstimatedMonthlyLoss {
  low: number;
  high: number;
  currency: "USD";
  avgJobValue: number;
  assumptions: string[];
  summary: string;
}

export interface AuditReport {
  found: boolean;
  business: string;
  city: string;
  score: number;
  headline: string;
  estimatedMonthlyLoss: EstimatedMonthlyLoss;
  findings: AuditFinding[];
  topFixes: string[];
  offer: Offer | null;
  competitors: { name: string; rating: number; reviewCount: number }[];
}

const normalize = (s: string) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Words that don't identify a business on their own ("Smith Plumbing & Heating LLC" -> "smith").
const GENERIC = new Set("llc inc co company the of and a an services service plumbing plumber plumbers heating cooling air hvac electric electrical electrician roofing roofer drain drains sewer water cleanup repair repairs pros pro group home solutions contractors contractor".split(" "));
const keyWords = (s: string) => normalize(s).split(" ").filter((w) => w.length > 1 && !GENERIC.has(w));

/** True when two business names refer to the same place ("Joe's Plumbing LLC" ~ "joes plumbing"). */
export function sameBusiness(a: string, b: string): boolean {
  const x = normalize(a).replace(/\b(llc|inc|co|company|the)\b/g, "").trim();
  const y = normalize(b).replace(/\b(llc|inc|co|company|the)\b/g, "").trim();
  if (!x || !y) return false;
  if (x === y) return true;
  // A bare trade word ("Plumbing") never matches someone else's business.
  const ka = keyWords(a), kb = new Set(keyWords(b));
  if (!ka.length || !kb.size) return false;
  if (x.includes(y) || y.includes(x)) return true;
  // Otherwise every distinctive word of the shorter name must appear in the longer one.
  const [small, big] = ka.length <= kb.size ? [ka, kb] : [[...kb], new Set(ka)];
  return small.every((w) => big.has(w));
}

const POINTS: Record<Severity, number> = { good: 25, warn: 12, bad: 0 };
const CONSERVATIVE_JOB_VALUE = 350;

function computeEstimatedMonthlyLoss(
  found: boolean,
  findings: AuditFinding[],
  open24h = false
): EstimatedMonthlyLoss {
  if (!found) {
    const lowJobs = 8;
    const highJobs = 16;
    const low = lowJobs * CONSERVATIVE_JOB_VALUE;
    const high = highJobs * CONSERVATIVE_JOB_VALUE;
    return {
      low,
      high,
      currency: "USD",
      avgJobValue: CONSERVATIVE_JOB_VALUE,
      assumptions: [
        `Uses a conservative $${CONSERVATIVE_JOB_VALUE} average local service ticket.`,
        `Estimates ${lowJobs}–${highJobs} missed local search jobs per month when a business is invisible on Google Maps.`,
        "Conservative planning range only; actual monthly loss depends on trade, call volume, and close rate.",
      ],
      summary: `Estimated $${low.toLocaleString("en-US")}–$${high.toLocaleString("en-US")}/mo in leaked jobs because local searchers cannot find your listing.`,
    };
  }

  let lowJobs = 0;
  let highJobs = 0;
  const activeGaps: string[] = [];

  for (const f of findings) {
    if (f.severity === "good") continue;
    if (f.area === "maps") {
      lowJobs += f.severity === "bad" ? 4 : 2;
      highJobs += f.severity === "bad" ? 8 : 4;
      activeGaps.push(f.severity === "bad" ? "not in main map results (4–8 jobs/mo)" : "ranked below top 3 on Maps (2–4 jobs/mo)");
    } else if (f.area === "reviews") {
      lowJobs += f.severity === "bad" ? 3 : 1;
      highJobs += f.severity === "bad" ? 6 : 3;
      activeGaps.push(f.severity === "bad" ? "low review proof (3–6 jobs/mo)" : "trailing competitor review count (1–3 jobs/mo)");
    } else if (f.area === "website") {
      lowJobs += 2;
      highJobs += 5;
      activeGaps.push("missing or free-builder website (2–5 jobs/mo)");
    } else if (f.area === "missed_calls") {
      lowJobs += open24h ? 3 : 2;
      highJobs += open24h ? 6 : 4;
      activeGaps.push(open24h ? "after-hours missed calls without text-back (3–6 jobs/mo)" : "unanswered calls during jobs without text-back (2–4 jobs/mo)");
    }
  }

  const low = lowJobs * CONSERVATIVE_JOB_VALUE;
  const high = highJobs * CONSERVATIVE_JOB_VALUE;
  const gapCount = activeGaps.length;

  return {
    low,
    high,
    currency: "USD",
    avgJobValue: CONSERVATIVE_JOB_VALUE,
    assumptions: [
      `Uses a conservative $${CONSERVATIVE_JOB_VALUE} average local service ticket.`,
      gapCount > 0
        ? `Derived strictly from ${gapCount} detected gap${gapCount === 1 ? "" : "s"}: ${activeGaps.join("; ")}.`
        : "No active leak gaps detected from public Google Maps signals.",
      "Assumes 30%–40% of lost callers would have booked; treat as a conservative planning range, not a guarantee.",
    ],
    summary:
      gapCount > 0
        ? `Estimated $${low.toLocaleString("en-US")}–$${high.toLocaleString("en-US")}/mo in leaked jobs across ${gapCount} detected gap${gapCount === 1 ? "" : "s"}.`
        : "No major monthly leak detected from public Google Maps signals.",
  };
}

function buildHeadline(business: string, city: string, found: boolean, score: number, findings: AuditFinding[]): string {
  if (!found) {
    return `Critical. ${business} did not appear on Google Maps in ${city} — urgent local callers are going straight to competing shops.`;
  }
  const badCount = findings.filter((f) => f.severity === "bad").length;
  if (score < 50 || badCount >= 2) {
    return `Critical. ${business} scored ${score}/100 in ${city} with ${badCount} high-impact gap${badCount === 1 ? "" : "s"} leaking calls, trust, and booked revenue every week.`;
  }
  if (score < 75) {
    return `Careful. ${business} scored ${score}/100 in ${city} — visible gaps are handing ready-to-book local calls to nearby competitors.`;
  }
  return `Watch. ${business} scored ${score}/100 in ${city} — strong local presence, with missed-call coverage still open to leaked jobs.`;
}

export function buildAudit(business: string, city: string, target: PlaceResult | null, others: PlaceResult[]): AuditReport {
  const competitors = others
    .filter((p) => !target || !sameBusiness(p.companyName, target.companyName))
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .slice(0, 3)
    .map((p) => ({ name: p.companyName, rating: p.rating, reviewCount: p.reviewCount }));
  const avgReviews = competitors.length ? Math.round(competitors.reduce((s, c) => s + c.reviewCount, 0) / competitors.length) : 0;

  if (!target) {
    const consequence = `Critical. A Google Maps search for "${business}" in ${city} returned nothing, which sends ready-to-book homeowners straight to competing shops and costs you inbound calls and revenue every week.`;
    const findings: AuditFinding[] = [{
      area: "maps",
      severity: "bad",
      severityLabel: "Critical.",
      headline: "Not found on Google Maps",
      detail: consequence,
      consequence,
      fix: "Claim or create your free Google Business Profile at business.google.com and verify it.",
    }];
    const estimatedMonthlyLoss = computeEstimatedMonthlyLoss(false, findings, false);
    return {
      found: false,
      business,
      city,
      score: 0,
      headline: buildHeadline(business, city, false, 0, findings),
      estimatedMonthlyLoss,
      findings,
      topFixes: [
        findings[0].fix!,
        "Add your hours, service area, phone and 10+ real photos.",
        "Ask your last 10 happy customers for a Google review.",
      ],
      offer: matchOffer({ website: "", reviewCount: 0 }),
      competitors,
    };
  }

  const findings: AuditFinding[] = [];
  const rank = others.findIndex((p) => sameBusiness(p.companyName, target.companyName));
  if (rank >= 0 && rank < 3) {
    const consequence = `Note. Showing up #${rank + 1} in ${city} puts you inside the top-3 Map Pack where most callers tap first, protecting your inbound call volume.`;
    findings.push({
      area: "maps",
      severity: "good",
      severityLabel: "Note.",
      headline: `You show up #${rank + 1} on the map`,
      detail: consequence,
      consequence,
    });
  } else if (rank >= 0) {
    const consequence = `Careful. Showing up #${rank + 1} places you below the top-3 Map Pack where most homeowners stop scrolling, costing you inbound calls every week.`;
    findings.push({
      area: "maps",
      severity: "warn",
      severityLabel: "Careful.",
      headline: `You show up #${rank + 1}, below the top 3`,
      detail: consequence,
      consequence,
      fix: "Fill out every field of your Google Business Profile and post a photo or update every week.",
    });
  } else {
    const consequence = "Critical. Your listing fell outside the main local Map results, hiding your business from urgent searchers and costing you high-intent calls and booked jobs.";
    findings.push({
      area: "maps",
      severity: "bad",
      severityLabel: "Critical.",
      headline: "Not in the main local Map results",
      detail: consequence,
      consequence,
      fix: "Fill out every field of your Google Business Profile and post a photo or update every week.",
    });
  }

  const r = target.reviewCount, stars = target.rating;
  if (r < 20 || (stars > 0 && stars < 4)) {
    const reason = avgReviews
      ? `The top competitors near you average ${avgReviews} reviews while you have ${r}`
      : "Fewer than 20 reviews leaves buyers with too little social proof";
    const consequence = `Critical. ${reason}, making homeowners hesitate and dial a higher-rated rival instead — costing you trust and booked jobs.`;
    findings.push({
      area: "reviews",
      severity: "bad",
      severityLabel: "Critical.",
      headline: `${r} reviews${stars ? `, ${stars}★` : ""}`,
      detail: consequence,
      consequence,
      fix: "Text every happy customer a direct review link the same day you finish the job.",
    });
  } else if (avgReviews && r < avgReviews) {
    const consequence = `Careful. Top nearby shops average ${avgReviews} reviews versus your ${r}, which pulls undecided callers toward competitors with stronger proof and costs you steady call volume.`;
    findings.push({
      area: "reviews",
      severity: "warn",
      severityLabel: "Careful.",
      headline: `${r} reviews, ${stars}★`,
      detail: consequence,
      consequence,
      fix: "Set up automatic review requests after every job to close the gap.",
    });
  } else {
    const consequence = "Note. Your review count and rating match or lead nearby competitors, earning homeowner trust before they call.";
    findings.push({
      area: "reviews",
      severity: "good",
      severityLabel: "Note.",
      headline: `${r} reviews, ${stars}★`,
      detail: consequence,
      consequence,
    });
  }

  if (isFreeOrMissingWebsite(target.website)) {
    const consequence = target.website
      ? "Critical. Relying on a free page-builder site signals a part-time operation to cautious homeowners, costing you trust and high-margin jobs."
      : "Critical. Listing no website forces buyers to gamble on an unproven shop, sending mobile visitors straight to competitors and costing you trust and money.";
    findings.push({
      area: "website",
      severity: "bad",
      severityLabel: "Critical.",
      headline: target.website ? "Only a free page-builder site" : "No website listed",
      detail: consequence,
      consequence,
      fix: "Get a simple, fast, mobile-first website with a big tap-to-call button.",
    });
  } else {
    const consequence = `Note. Your website (${target.website}) is linked on Maps; keep a clear tap-to-call button visible on mobile so visitors do not drop off.`;
    findings.push({
      area: "website",
      severity: "good",
      severityLabel: "Note.",
      headline: "You have a website",
      detail: consequence,
      consequence,
    });
  }

  if (target.open24h) {
    const consequence = "Careful. Advertising 24-hour service creates an immediate-answer expectation; every after-hours caller who hits voicemail dials the next listing within a minute, costing you high-margin emergency money.";
    findings.push({
      area: "missed_calls",
      severity: "warn",
      severityLabel: "Careful.",
      headline: "24-hour service without missed-call backup",
      detail: consequence,
      consequence,
      fix: "Turn on missed-call text back so every missed caller gets a reply in seconds.",
    });
  } else {
    const consequence = "Watch. Most callers will not leave a voicemail when you are on a job site, so every unanswered ring quietly leaks booked calls and monthly money to whoever picks up next.";
    findings.push({
      area: "missed_calls",
      severity: "warn",
      severityLabel: "Watch.",
      headline: "No missed-call safety net detected",
      detail: consequence,
      consequence,
      fix: "Turn on missed-call text back so every missed caller gets a reply in seconds.",
    });
  }

  const score = Math.round(findings.reduce((s, f) => s + POINTS[f.severity], 0));
  const order: Record<Severity, number> = { bad: 0, warn: 1, good: 2 };
  const topFixes = [...findings].sort((a, b) => order[a.severity] - order[b.severity]).filter((f) => f.fix).slice(0, 3).map((f) => f.fix!);
  const estimatedMonthlyLoss = computeEstimatedMonthlyLoss(true, findings, Boolean(target.open24h));

  return {
    found: true,
    business: target.companyName,
    city,
    score,
    headline: buildHeadline(target.companyName, city, true, score, findings),
    estimatedMonthlyLoss,
    findings,
    topFixes,
    offer: matchOffer({ website: target.website, rating: stars, reviewCount: r, open24h: target.open24h }),
    competitors,
  };
}

/** Looks the business and its local competitors up on Google Maps via treg, then builds the report. */
export async function runAudit(token: string, org: string, business: string, city: string, trade: string): Promise<AuditReport> {
  const call = async (query: string, limit: number): Promise<PlaceResult[]> => {
    const res = await fetch("https://treg.to/call/crawl4ai.google.serp.maps", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Treg-Token": token, ...(org ? { "X-Treg-Org": org } : {}) },
      body: JSON.stringify({ query, location: city, limit }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Maps lookup failed (HTTP ${res.status})`);
    const data = (await res.json()) as any;
    return (Array.isArray(data?.rows) ? data.rows : []).map((row: any) => placeFromTregRow(row, city)).filter(Boolean) as PlaceResult[];
  };
  const [market, direct] = await Promise.all([call(trade || "plumber", 20), call(business, 5)]);
  const target = market.find((p) => sameBusiness(p.companyName, business)) || direct.find((p) => sameBusiness(p.companyName, business)) || null;
  return buildAudit(business, city, target, market);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]!));
const ICON: Record<Severity, string> = { good: "✅", warn: "⚠️", bad: "❌" };

/** Email/HTML rendering of a report. */
export function auditHtml(r: AuditReport, siteUrl: string): string {
  const loss = r.estimatedMonthlyLoss;
  const lossBox = loss
    ? `<div style="background:#111317;color:#F4F5F7;border:1px solid #DC2626;border-radius:10px;padding:14px 16px;margin:14px 0">
<div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#EF4444;font-weight:700">Estimated Monthly Leak</div>
<div style="font-size:24px;font-weight:800;margin:4px 0;color:#FFFFFF">$${loss.low.toLocaleString("en-US")} – $${loss.high.toLocaleString("en-US")}/mo</div>
<div style="font-size:13px;color:#D1D5DB">${esc(loss.summary)}</div>
</div>`
    : "";
  const rows = r.findings.map((f) => `<tr><td style="padding:8px;vertical-align:top">${ICON[f.severity]}</td><td style="padding:8px"><b>${esc(f.headline)}</b><br><span style="color:#444">${esc(f.consequence || f.detail)}</span></td></tr>`).join("");
  const fixes = r.topFixes.map((f) => `<li style="margin:6px 0">${esc(f)}</li>`).join("");
  const offer = r.offer ? `<p style="margin-top:20px">Want it handled for you? Our <b>${esc(r.offer.name)}</b> plan fixes this${r.offer.setupPrice ? ` ($${r.offer.setupPrice} setup + $${r.offer.monthlyPrice}/mo)` : ` ($${r.offer.monthlyPrice}/mo)`}. Reply to this email and we will set it up.</p>` : "";
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#111">
<h2 style="margin-bottom:4px">Your Lead Leak Audit: ${esc(r.business)}</h2>
<p style="color:#555;margin-top:0">${esc(r.city)} · Score <b>${r.score}/100</b></p>
<p style="font-size:15px;color:#111"><b>${esc(r.headline)}</b></p>
${lossBox}
<table style="border-collapse:collapse;width:100%">${rows}</table>
<h3>Your top 3 fixes</h3><ol>${fixes}</ol>${offer}
<p style="font-size:12px;color:#888;margin-top:28px">Based on public Google Maps data at the time of your request. Conservative estimates only; results vary. <a href="${siteUrl}/disclaimer">Disclaimers</a> · <a href="${siteUrl}/privacy#opt-out">Unsubscribe</a></p></div>`;
}
