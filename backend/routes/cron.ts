import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { serverDb, supabaseSecretKey } from "../lib/db.js";
import { sendEmail, escapeHtml, getSiteUrl, buildOutreachEmail } from "../lib/email.js";
import { generateAIContent } from "../lib/ai.js";
import type { Db } from "../../shared/dbAdapter.js";

// Per-run safety caps so a single scheduled tick can never exhaust email or AI quotas.
export const DEFAULT_MAX_REMINDERS_PER_TICK = 10;
export const DEFAULT_MAX_FOLLOWUPS_PER_TICK = 10;
export const MAX_ALLOWED_CAP_PER_TICK = 50;
export const DEFAULT_INVOICE_FETCH_LIMIT = 100;
export const DEFAULT_SEQUENCE_FETCH_LIMIT = 100;
export const DEFAULT_FOLLOWUP_WINDOW_HOURS = 48;
export const DEFAULT_FOLLOWUP_SCORE_THRESHOLD = 60;
export const MAX_FOLLOWUP_STEP = 5;

const SUPPRESSED_ANALYTICS_EVENTS = new Set([
  "bounced",
  "dropped",
  "spam_report",
  "unsubscribed",
  "replied",
]);

export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

export interface InvoiceEscalation {
  level: 1 | 2 | 3;
  reminderType: "initial" | "follow_up" | "final_notice";
  ageHours: number;
}

export interface ReminderTickSummary {
  checked: number;
  eligible: number;
  sent: number;
  skipped: number;
  failed: number;
  capped: boolean;
  cap: number;
}

export interface FollowupTickSummary {
  checked: number;
  eligible: number;
  advanced: number;
  emailed: number;
  markedDead: number;
  skipped: number;
  capped: boolean;
  cap: number;
}

export interface PipelineTickResult {
  ok: true;
  dryRun: boolean;
  checkedAt: string;
  reminders: ReminderTickSummary;
  followups: FollowupTickSummary;
  note?: string;
}

export interface PipelineTickDeps {
  getDb?: (env: Record<string, string>) => { db: Db };
  sendEmailFn?: typeof sendEmail;
  generateAIContentFn?: typeof generateAIContent;
  now?: () => number;
}

/** True when running in a production or Vercel deployment environment. */
export function isProductionEnv(env?: Record<string, string | undefined>): boolean {
  const nodeEnv = env && "NODE_ENV" in env ? env.NODE_ENV : process.env.NODE_ENV;
  const vercel = env && "VERCEL" in env ? env.VERCEL : process.env.VERCEL;
  const vercelEnv = env && "VERCEL_ENV" in env ? env.VERCEL_ENV : process.env.VERCEL_ENV;
  return nodeEnv === "production" || vercel === "1" || vercelEnv === "production";
}

/** Resolve CRON_SECRET from Hono env bindings first, falling back to process.env. */
export function resolveCronSecret(env?: Record<string, string | undefined>): string {
  if (env && "CRON_SECRET" in env) {
    return (env.CRON_SECRET ?? "").trim();
  }
  return (process.env.CRON_SECRET ?? "").trim();
}

/** Extract Bearer token from an Authorization header; returns null if malformed or empty. */
export function extractBearerToken(authorization?: string | null): string | null {
  if (!authorization) return null;
  const match = authorization.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

/**
 * Constant-time secret comparison using fixed-length SHA-256 digests so neither
 * secret bytes nor secret length leak via timing side channels.
 */
export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const digestA = createHash("sha256").update(provided, "utf8").digest();
  const digestB = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

/**
 * Strictly validate Vercel Cron Authorization header.
 * Always fails closed (503) when CRON_SECRET is missing, and returns 401 when
 * the Bearer token is missing or invalid.
 */
export function verifyCronAuth(params: {
  authorization?: string | null;
  env?: Record<string, string | undefined>;
}): CronAuthResult {
  const secret = resolveCronSecret(params.env);
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: isProductionEnv(params.env)
        ? "CRON_SECRET is not configured in production"
        : "CRON_SECRET is not configured",
    };
  }

  const token = extractBearerToken(params.authorization);
  if (!token || !safeCompareSecret(token, secret)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true };
}

/** Parse ?dryRun=1 / ?dryRun=true or JSON body { dryRun: true }. */
export function isDryRunRequest(queryValue?: string | null, bodyDryRun?: unknown): boolean {
  if (typeof queryValue === "string") {
    const normalized = queryValue.trim().toLowerCase();
    if (normalized === "1" || normalized === "true" || normalized === "yes") return true;
  }
  return bodyDryRun === true || bodyDryRun === "1" || bodyDryRun === "true";
}

/** Clamp a configured numeric cap into [1, max]. */
export function parseBoundedInt(
  raw: string | number | undefined,
  fallback: number,
  min = 1,
  max = MAX_ALLOWED_CAP_PER_TICK
): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, Math.floor(parsed));
}

/**
 * Determine whether an open unpaid invoice is overdue enough for an escalation
 * reminder. Invoices younger than 24h are skipped so automated ticks do not
 * duplicate the initial Stripe invoice email.
 */
export function computeInvoiceEscalation(
  createdAtIso?: string | null,
  nowMs = Date.now()
): InvoiceEscalation | null {
  if (!createdAtIso) return null;
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return null;
  const ageHours = (nowMs - createdMs) / 3_600_000;
  if (ageHours < 24) return null;
  if (ageHours > 168) {
    return { level: 3, reminderType: "final_notice", ageHours };
  }
  if (ageHours > 72) {
    return { level: 2, reminderType: "follow_up", ageHours };
  }
  return { level: 1, reminderType: "initial", ageHours };
}

/** Build the HTML email subject and body for an overdue invoice escalation level. */
export function buildInvoiceReminderEmail(params: {
  level: 1 | 2 | 3;
  amount: number;
  contactName?: string | null;
  companyName?: string | null;
  offerName?: string | null;
  env?: Record<string, string | undefined>;
}): { subject: string; html: string } {
  const siteUrl = getSiteUrl(params.env);
  const safeSiteUrl = escapeHtml(siteUrl);
  const safeSiteLabel = escapeHtml(siteUrl.replace(/^https?:\/\//, ""));
  const offerName = params.offerName || "AImHighAI Service Plan";
  const safeContactName = escapeHtml(params.contactName || "there");
  const safeOfferName = escapeHtml(offerName);
  const safeCompanyName = escapeHtml(params.companyName || "");
  const formattedAmount = Number(params.amount || 0).toLocaleString("en-US");

  const subjects: Record<1 | 2 | 3, string> = {
    1: `Invoice ready — $${formattedAmount} | ${params.companyName || offerName}`,
    2: `Follow-up: Outstanding invoice for ${params.companyName || offerName}`,
    3: `Final Notice: Overdue invoice — action required`,
  };
  const footer = `<hr style="border:none;border-top:1px solid #eee;margin:20px 0"/><p style="color:#888;font-size:12px">— AImHighAI<br/><a href="${safeSiteUrl}" style="color:#0D9488">${safeSiteLabel}</a></p>`;
  const bodies: Record<1 | 2 | 3, string> = {
    1: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p>Your <strong>${safeOfferName}</strong> invoice${safeCompanyName ? ` for ${safeCompanyName}` : ""} of <strong>$${formattedAmount}</strong> is ready.</p>${footer}</div>`,
    2: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p>Follow-up on your outstanding <strong>${safeOfferName}</strong> invoice of <strong>$${formattedAmount}</strong>. Services are on hold pending payment.</p>${footer}</div>`,
    3: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p><strong>Final Notice:</strong> Your <strong>${safeOfferName}</strong> invoice of <strong>$${formattedAmount}</strong> is overdue. Pay within 24h or your slot will be reassigned.</p>${footer}</div>`,
  };

  return {
    subject: subjects[params.level],
    html: bodies[params.level],
  };
}

function buildFallbackFollowupBody(companyName: string): string {
  const cleanCompany = (companyName || "your shop").trim();
  return `Quick follow-up on my earlier note regarding ${cleanCompany}. We spotted a few concrete gaps on Google Maps and missed-call capture that are likely costing booked jobs each week. Would it be useful if I sent over the 1-page breakdown?`;
}

function isUsableAiBody(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("AI content (") || trimmed.startsWith("AI generated content (")) {
    return false;
  }
  return true;
}

function hasDatabaseConfig(env: Record<string, string>): boolean {
  return Boolean((env.SUPABASE_URL || "").trim() && supabaseSecretKey(env).trim());
}

/**
 * Execute one bounded pipeline tick:
 * 1. Check overdue open invoices eligible for escalation reminders.
 * 2. Check stale, consent-verified outreach sequences eligible for smart follow-up.
 * In dryRun mode, never sends emails, never calls AI, and never mutates DB rows.
 */
export async function runPipelineTick(
  env: Record<string, string>,
  opts: { dryRun: boolean; deps?: PipelineTickDeps }
): Promise<PipelineTickResult> {
  const nowFn = opts.deps?.now ?? Date.now;
  const nowMs = nowFn();
  const checkedAt = new Date(nowMs).toISOString();

  const maxReminders = parseBoundedInt(env.CRON_MAX_REMINDERS, DEFAULT_MAX_REMINDERS_PER_TICK);
  const maxFollowups = parseBoundedInt(env.CRON_MAX_FOLLOWUPS, DEFAULT_MAX_FOLLOWUPS_PER_TICK);
  const followupWindowHours = parseBoundedInt(
    env.CRON_FOLLOWUP_WINDOW_HOURS,
    DEFAULT_FOLLOWUP_WINDOW_HOURS,
    1,
    720
  );
  const scoreThreshold = parseBoundedInt(
    env.CRON_FOLLOWUP_SCORE_THRESHOLD,
    DEFAULT_FOLLOWUP_SCORE_THRESHOLD,
    0,
    100
  );

  const reminders: ReminderTickSummary = {
    checked: 0,
    eligible: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    capped: false,
    cap: maxReminders,
  };

  const followups: FollowupTickSummary = {
    checked: 0,
    eligible: 0,
    advanced: 0,
    emailed: 0,
    markedDead: 0,
    skipped: 0,
    capped: false,
    cap: maxFollowups,
  };

  const dbFactory = opts.deps?.getDb;
  if (!dbFactory && !hasDatabaseConfig(env)) {
    if (opts.dryRun) {
      return {
        ok: true,
        dryRun: true,
        checkedAt,
        reminders,
        followups,
        note: "Dry run completed without database credentials; no queries or mutations executed.",
      };
    }
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the server");
  }

  const blink = dbFactory ? dbFactory(env) : serverDb(env);
  const sendEmailFn = opts.deps?.sendEmailFn ?? sendEmail;
  const generateAIContentFn = opts.deps?.generateAIContentFn ?? generateAIContent;
  const hasEmailProvider = Boolean(env.SENDGRID_API_KEY || env.RESEND_API_KEY);

  // ─── 1. Overdue Unpaid Invoices -> Escalation Reminders ─────────────────────
  const openInvoices = (await blink.db.invoices.list({
    where: { status: "open" },
    orderBy: { createdAt: "asc" },
    limit: DEFAULT_INVOICE_FETCH_LIMIT,
  })) as any[];

  reminders.checked = openInvoices.length;
  let reminderAttempts = 0;

  for (const inv of openInvoices) {
    const escalation = computeInvoiceEscalation(inv.createdAt, nowMs);
    if (!escalation) continue;

    const existing = (await blink.db.invoiceReminders.list({
      where: { invoiceId: inv.id, userId: inv.userId },
    })) as any[];
    const alreadyHandledAtLevel = existing.some(
      (r: any) => r.escalationLevel === escalation.level && r.status !== "failed"
    );
    if (alreadyHandledAtLevel) continue;

    const leads = (await blink.db.leads.list({
      where: { id: inv.leadId, userId: inv.userId },
      limit: 1,
    })) as any[];
    const lead = leads[0];

    if (!lead?.contactEmail) {
      reminders.skipped++;
      if (!opts.dryRun) {
        await blink.db.invoiceReminders.create({
          id: randomUUID(),
          userId: inv.userId,
          invoiceId: inv.id,
          reminderType: escalation.reminderType,
          status: "skipped",
          escalationLevel: escalation.level,
        });
      }
      continue;
    }

    reminders.eligible++;

    if (opts.dryRun) continue;

    if (reminderAttempts >= maxReminders) {
      reminders.capped = true;
      break;
    }

    if (!hasEmailProvider) {
      reminders.skipped++;
      continue;
    }

    reminderAttempts++;
    const reminderId = randomUUID();
    await blink.db.invoiceReminders.create({
      id: reminderId,
      userId: inv.userId,
      invoiceId: inv.id,
      reminderType: escalation.reminderType,
      status: "pending",
      escalationLevel: escalation.level,
    });

    const { subject, html } = buildInvoiceReminderEmail({
      level: escalation.level,
      amount: Number(inv.amount || 0),
      contactName: lead.contactName,
      companyName: lead.companyName,
      offerName: lead.offerName,
      env,
    });
    const sent = await sendEmailFn(env, lead.contactEmail, subject, html);
    await blink.db.invoiceReminders.update(reminderId, {
      status: sent ? "sent" : "failed",
      sentAt: new Date(nowFn()).toISOString(),
    });
    if (sent) reminders.sent++;
    else reminders.failed++;
  }

  // ─── 2. Stale Outreach Sequences -> Smart Follow-Up ─────────────────────────
  const sequences = (await blink.db.outreachSequences.list({
    where: { status: "sent" },
    orderBy: { createdAt: "asc" },
    limit: DEFAULT_SEQUENCE_FETCH_LIMIT,
  })) as any[];

  followups.checked = sequences.length;

  for (const seq of sequences) {
    if (Number(seq.step || 0) >= MAX_FOLLOWUP_STEP) continue;
    const lastTs = new Date(seq.lastSentAt || seq.createdAt).getTime();
    if (!Number.isFinite(lastTs)) continue;
    const hoursAgo = (nowMs - lastTs) / 3_600_000;
    if (hoursAgo < followupWindowHours) continue;

    const leads = (await blink.db.leads.list({
      where: { id: seq.leadId, userId: seq.userId },
      limit: 1,
    })) as any[];
    const lead = leads[0];

    // Approval-first gate: never auto-email unverified/unconsented leads.
    if (!lead || !lead.consentObtained) {
      followups.skipped++;
      continue;
    }

    const analytics = (await blink.db.outreachAnalytics.list({
      where: { leadId: seq.leadId, userId: seq.userId },
      limit: 25,
    })) as any[];
    const suppressed = analytics.some((ev: any) => SUPPRESSED_ANALYTICS_EVENTS.has(ev.eventType));
    if (suppressed) {
      followups.skipped++;
      continue;
    }

    const scores = (await blink.db.leadScores.list({
      where: { leadId: seq.leadId, userId: seq.userId },
      limit: 1,
    })) as any[];
    const score = scores[0]?.overallScore ?? 50;

    if (score < scoreThreshold) {
      if (!opts.dryRun) {
        await blink.db.outreachSequences.update(seq.id, { status: "dead" });
        followups.markedDead++;
      } else {
        followups.skipped++;
      }
      continue;
    }

    if (!lead.contactEmail) {
      followups.skipped++;
      continue;
    }

    followups.eligible++;

    if (opts.dryRun) continue;

    if (followups.advanced >= maxFollowups) {
      followups.capped = true;
      break;
    }

    if (!hasEmailProvider) {
      followups.skipped++;
      continue;
    }

    const nextStep = Number(seq.step || 1) + 1;
    const generated = await generateAIContentFn(
      env,
      `Write a short (3-sentence) polite follow-up email, step ${nextStep} of ${MAX_FOLLOWUP_STEP}, for ${lead.companyName} (${lead.contactName || "owner"}). Reference our earlier note about their Google Maps and missed-call gaps without repeating it verbatim. End with a low-pressure yes/no question. Plain English, no hype words.`
    );
    const followUpBody = isUsableAiBody(generated)
      ? generated.trim()
      : buildFallbackFollowupBody(lead.companyName);

    const emailSent = await sendEmailFn(
      env,
      lead.contactEmail,
      `Following up — ${lead.companyName}`,
      buildOutreachEmail(lead.contactName, lead.companyName, followUpBody, env)
    );

    if (!emailSent) {
      followups.skipped++;
      continue;
    }

    await blink.db.outreachSequences.update(seq.id, {
      step: nextStep,
      lastSentAt: new Date(nowFn()).toISOString(),
      lastEmailBody: followUpBody,
    });
    await blink.db.outreachAnalytics.create({
      id: randomUUID(),
      userId: seq.userId,
      sequenceId: seq.id,
      leadId: seq.leadId,
      step: nextStep,
      eventType: "sent",
      metadata: JSON.stringify({ followUp: true, source: "cron", score, emailSent: true }),
    });
    followups.advanced++;
    followups.emailed++;
  }

  return {
    ok: true,
    dryRun: opts.dryRun,
    checkedAt,
    reminders,
    followups,
  };
}

/** Factory allowing dependency injection in unit tests while exporting the default router. */
export function createCronRoutes(deps?: PipelineTickDeps) {
  const router = new Hono<{ Bindings: Record<string, string> }>();

  const handlePipelineTick = async (c: any) => {
    const env = (c.env || {}) as Record<string, string>;
    const auth = verifyCronAuth({
      authorization: c.req.header("Authorization"),
      env,
    });

    if (!auth.ok) {
      return c.json({ ok: false, error: auth.error }, auth.status);
    }

    let bodyDryRun: unknown = undefined;
    if (c.req.method === "POST") {
      const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
      bodyDryRun = body?.dryRun;
    }
    const dryRun = isDryRunRequest(c.req.query("dryRun"), bodyDryRun);

    try {
      const result = await runPipelineTick(env, { dryRun, deps });
      return c.json(result, 200);
    } catch (e: any) {
      return c.json({ ok: false, error: e?.message || "Cron pipeline tick failed" }, 500);
    }
  };

  router.get("/pipeline-tick", handlePipelineTick);
  router.post("/pipeline-tick", handlePipelineTick);

  return router;
}

export const cronRoutes = createCronRoutes();
export default cronRoutes;
