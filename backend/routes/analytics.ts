import { Hono } from "hono";
import { serverDb } from "../lib/db.js";
import { requireUser, optionalUserId, isOwnerEmail } from "../lib/auth.js";
import { resolveUserEntitlements } from "../stripe.js";
import { extractClientIp } from "./optin.js";

const analyticsApp = new Hono<{ Bindings: Record<string, string> }>();

export const FUNNEL_EVENTS = [
  "landing_viewed",
  "audit_started",
  "audit_completed",
  "audit_result_viewed",
  "calculator_completed",
  "offer_cta_clicked",
  "signup_completed",
  "first_search_completed",
  "lead_opened",
  "outreach_approved",
  "checkout_started",
  "paid_conversion",
] as const;

export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];
const FUNNEL_EVENT_SET = new Set<string>(FUNNEL_EVENTS);

const EVENT_RATE_LIMIT_MAX = 60;
const EVENT_RATE_LIMIT_WINDOW_MS = 60_000;
const eventRateHits = new Map<string, number[]>();

function checkEventRateLimit(ip: string, max = EVENT_RATE_LIMIT_MAX, windowMs = EVENT_RATE_LIMIT_WINDOW_MS) {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (eventRateHits.size > 1000) {
    for (const [k, list] of eventRateHits) {
      const active = list.filter((t) => t > cutoff);
      if (active.length === 0) eventRateHits.delete(k);
      else eventRateHits.set(k, active);
    }
  }
  const recent = (eventRateHits.get(ip) ?? []).filter((t) => t > cutoff);
  if (recent.length >= max) {
    eventRateHits.set(ip, recent);
    const retryAfterSeconds = Math.ceil(Math.max(1000, recent[0] + windowMs - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }
  recent.push(now);
  eventRateHits.set(ip, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

function cleanStr(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : null;
}

function cleanMetadata(val: unknown): Record<string, string | number | boolean> | null {
  if (!val || typeof val !== "object" || Array.isArray(val)) return null;
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (count >= 12) break;
    const key = k.trim().slice(0, 48);
    if (!key) continue;
    if (typeof v === "string") out[key] = v.trim().slice(0, 200);
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
    else if (typeof v === "boolean") out[key] = v;
    else continue;
    count++;
  }
  return count > 0 ? out : null;
}

// Public rate-limited 10-step funnel telemetry endpoint.
// Swallows DB failures gracefully (e.g., before 0006_funnel_events.sql runs) so UX never breaks.
analyticsApp.post("/event", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  const ip = extractClientIp((name) => c.req.header(name));
  const max = Number(env.ANALYTICS_EVENT_RATE_LIMIT_MAX) > 0
    ? Number(env.ANALYTICS_EVENT_RATE_LIMIT_MAX)
    : EVENT_RATE_LIMIT_MAX;
  const rl = checkEventRateLimit(ip, max, EVENT_RATE_LIMIT_WINDOW_MS);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSeconds));
    return c.json({ ok: false, error: "Too many events. Try again shortly." }, 429);
  }

  const len = Number(c.req.header("content-length") || 0);
  if (len > 4_096) return c.json({ ok: false, error: "Payload too large." }, 413);

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const event = typeof body?.event === "string" ? body.event.trim() : "";
  if (!FUNNEL_EVENT_SET.has(event)) {
    return c.json({ ok: false, error: "Unsupported funnel event." }, 400);
  }

  const userId = (await optionalUserId(env, c.req.header("Authorization") || null)) ?? null;
  const row = {
    event,
    userId,
    sessionId: cleanStr(body.sessionId, 120),
    niche: cleanStr(body.niche, 120),
    city: cleanStr(body.city, 120),
    source: cleanStr(body.source, 200),
    offerId: cleanStr(body.offerId, 64),
    metadata: cleanMetadata(body.metadata),
  };

  let persisted = false;
  try {
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const { sb } = serverDb(env);
      const { error } = await sb.from("funnelEvents").insert(row);
      if (error) {
        console.error("funnelEvents insert skipped:", error.message);
      } else {
        persisted = true;
      }
    }
  } catch (e: any) {
    console.error("funnelEvents persistence failed gracefully:", e?.message || e);
  }

  return c.json({ ok: true, persisted });
});

analyticsApp.get("/", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, c.req.header("Authorization") || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  const entitlements = await resolveUserEntitlements(env, user);
  if (!entitlements.canRunPipeline || !entitlements.canUseAnalytics) {
    return c.json({ error: "An active paid plan is required to view pipeline analytics." }, 403);
  }
  const userId = user.id;
  const blink = serverDb(env);

  try {
    const [totalLeads, totalOutreach, totalClients, paidInvoices, openInvoices, analyticsEvents, agentRuns] =
      await Promise.all([
        blink.db.leads.count({ where: { userId } }),
        blink.db.outreachSequences.count({ where: { userId } }),
        blink.db.leads.count({ where: { userId, status: "client" } }),
        blink.db.invoices.list({ where: { userId, status: "paid" } }),
        blink.db.invoices.list({ where: { userId, status: "open" } }),
        blink.db.outreachAnalytics.list({ where: { userId }, orderBy: { createdAt: "asc" }, limit: 500 }),
        blink.db.agentRuns.list({ where: { userId }, orderBy: { startedAt: "desc" }, limit: 100 }),
      ]);

    const revenue = (paidInvoices as any[]).reduce((s, i) => s + Number(i.amount), 0);
    const pending = (openInvoices as any[]).reduce((s, i) => s + Number(i.amount), 0);
    const sentCount = (analyticsEvents as any[]).filter((e) => e.eventType === "sent").length;
    const openCount = (analyticsEvents as any[]).filter((e) => e.eventType === "opened").length;
    const repliedCount = (analyticsEvents as any[]).filter((e) => e.eventType === "replied").length;
    const successRuns = (agentRuns as any[]).filter((r) => r.status === "success").length;
    const totalRuns = (agentRuns as any[]).length;

    const now = Date.now();
    const dailyMap: Record<string, any> = {};
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 86400000);
      const key = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      dailyMap[key] = { date: key, leads: 0, outreach: 0, revenue: 0 };
    }

    const allLeads = await blink.db.leads.list({ where: { userId }, orderBy: { createdAt: "asc" }, limit: 500 });
    for (const lead of allLeads as any[]) {
      const key = new Date(lead.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      if (dailyMap[key]) dailyMap[key].leads++;
    }
    const allSeqs = await blink.db.outreachSequences.list({ where: { userId }, orderBy: { createdAt: "asc" }, limit: 500 });
    for (const seq of allSeqs as any[]) {
      const key = new Date(seq.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      if (dailyMap[key]) dailyMap[key].outreach++;
    }
    for (const inv of paidInvoices as any[]) {
      const key = new Date(inv.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      if (dailyMap[key]) dailyMap[key].revenue += Number(inv.amount);
    }

    // 10-step funnel telemetry summary (gracefully returns empty arrays if migration hasn't run yet)
    let funnelSummary: {
      total: number;
      byEvent: Array<{ event: string; count: number }>;
      bySource: Array<{ source: string; count: number }>;
      byNiche: Array<{ niche: string; count: number }>;
    } = { total: 0, byEvent: [], bySource: [], byNiche: [] };

    try {
      const isOwner = isOwnerEmail(user.email);
      const rows = await blink.db.funnelEvents.list({
        ...(isOwner ? {} : { where: { userId } }),
        orderBy: { createdAt: "desc" },
        limit: 1000,
      }) as Array<{ event?: string; source?: string | null; niche?: string | null }>;

      if (rows.length > 0) {
        const eventCounts = new Map<string, number>();
        const sourceCounts = new Map<string, number>();
        const nicheCounts = new Map<string, number>();

        for (const row of rows) {
          if (row.event) eventCounts.set(row.event, (eventCounts.get(row.event) ?? 0) + 1);
          const src = (row.source || "").trim();
          if (src) sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1);
          const niche = (row.niche || "").trim();
          if (niche) nicheCounts.set(niche, (nicheCounts.get(niche) ?? 0) + 1);
        }

        funnelSummary = {
          total: rows.length,
          byEvent: FUNNEL_EVENTS.map((ev) => ({ event: ev, count: eventCounts.get(ev) ?? 0 })),
          bySource: [...sourceCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([source, count]) => ({ source, count })),
          byNiche: [...nicheCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([niche, count]) => ({ niche, count })),
        };
      }
    } catch (e: any) {
      console.error("funnelEvents summary unavailable:", e?.message || e);
    }

    return c.json({
      summary: {
        totalLeads, totalOutreach, totalClients, revenue, pending,
        sentCount: sentCount || totalOutreach,
        openCount, repliedCount,
        openRate: (sentCount > 0 ? ((openCount / sentCount) * 100) : 0).toFixed(1),
        replyRate: (sentCount > 0 ? ((repliedCount / sentCount) * 100) : 0).toFixed(1),
        conversionRate: (totalLeads > 0 ? ((totalClients / totalLeads) * 100) : 0).toFixed(1),
        agentSuccessRate: (totalRuns > 0 ? ((successRuns / totalRuns) * 100) : 0).toFixed(1),
      },
      dailyData: Object.values(dailyMap),
      outreachFunnel: [
        { stage: "Sent", value: sentCount || totalOutreach },
        { stage: "Opened", value: openCount },
        { stage: "Replied", value: repliedCount },
        { stage: "Clients", value: totalClients },
      ],
      funnelEvents: funnelSummary,
    });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

export default analyticsApp;
