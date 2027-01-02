import { Hono } from "hono";
import { cors } from "hono/cors";
import { serverDb } from "./lib/db.js";
import { runOrchestration } from "./routes/orchestrator.js";
import { generateAIContent } from "./lib/ai.js";
import { sendEmail, buildOutreachEmail } from "./lib/email.js";
import { requireUser } from "./lib/auth.js";
import stripeApp, { resolveUserEntitlements } from "./stripe.js";
import healthApp from "./routes/health.js";
import { optinApp } from "./routes/optin.js";
import analyticsApp from "./routes/analytics.js";
import affiliatesApp from "./routes/affiliates.js";
import remindersApp from "./routes/reminders.js";
import emailWebhookApp from "./routes/emailWebhook.js";
import previewApp from "./routes/preview.js";
import optinsAdminApp from "./routes/optinsAdmin.js";
import { cronRoutes } from "./routes/cron.js";

const app = new Hono<{ Bindings: Record<string, string> }>();
app.use("*", cors());

// ─── Orchestrator ─────────────────────────────────────────────────────────────
app.all("/orchestrator", async (c) => {
  const env = c.env as Record<string, string>;
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, c.req.header("Authorization") || null);
  } catch (e: any) {
    return c.json({ success: false, error: e.message }, 401);
  }

  let body: any;
  try {
    body = await c.req.json();
  } catch (e: any) {
    return c.json({ success: false, error: `Invalid request body: ${e.message}` }, 400);
  }

  const entitlements = await resolveUserEntitlements(env, user);
  if (!entitlements.canRunPipeline) {
    return c.json({ success: false, error: "An active paid plan is required to run the pipeline." }, 403);
  }
  if (body?.agentName === "Outreach" && !entitlements.canUseOutreach) {
    return c.json({ success: false, error: "Outreach requires the Review Growth, Missed-Call Text-Back, or Local SEO plan." }, 403);
  }

  const run = runOrchestration(env, user.id, body, { canUseOutreach: entitlements.canUseOutreach }).catch(console.error);
  // waitUntil keeps the run alive past this response on runtimes that support it.
  // Guard it — if executionCtx isn't populated by the host runtime, don't let that
  // throw and fail the whole request; the promise still runs regardless.
  try {
    c.executionCtx?.waitUntil(run);
  } catch (e) {
    console.error("waitUntil unavailable:", e);
  }
  return c.json({ success: true, message: "Pipeline started" });
});

// ─── Smart Follow-up ──────────────────────────────────────────────────────────
app.post("/smart-followup", async (c) => {
  const env = c.env as Record<string, string>;
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, c.req.header("Authorization") || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  const entitlements = await resolveUserEntitlements(env, user);
  if (!entitlements.canUseOutreach) {
    return c.json({ error: "Smart follow-up requires the Review Growth, Missed-Call Text-Back, or Local SEO plan." }, 403);
  }
  const userId = user.id;
  const blink = serverDb(env);
  const body = await c.req.json().catch(() => ({} as any));
  const windowHours = Number(body?.windowHours) > 0 ? Number(body.windowHours) : 24;
  const threshold = Number.isFinite(body?.threshold) ? Number(body.threshold) : 60;

  const hasEmailProvider = !!(env.SENDGRID_API_KEY || env.RESEND_API_KEY);

  try {
    const sequences = await blink.db.outreachSequences.list({ where: { userId, status: "sent" }, limit: 50 }) as any[];
    let advanced = 0, emailed = 0;

    for (const seq of sequences) {
      if (seq.step >= 5) continue;
      const hoursAgo = (Date.now() - new Date(seq.lastSentAt || seq.createdAt).getTime()) / 3600000;
      if (hoursAgo < windowHours) continue;

      const scores = await blink.db.leadScores.list({ where: { leadId: seq.leadId, userId }, limit: 1 }) as any[];
      const score = scores[0]?.overallScore || 50;

      if (score >= threshold) {
        const leads = await blink.db.leads.list({ where: { id: seq.leadId, userId }, limit: 1 }) as any[];
        const lead = leads[0];
        if (!lead || !lead.consentObtained) { continue; } // never auto-email unverified leads
        const nextStep = seq.step + 1;
        const followUpBody = await generateAIContent(env, `Write a short (3-sentence) polite follow-up cold email, step ${nextStep} of 5, for ${lead.companyName} (${lead.contactName || "decision maker"}). Reference the earlier outreach about their preview website/SEO gaps without repeating it verbatim. End with a low-pressure yes/no question.`);
        await blink.db.outreachSequences.update(seq.id, { step: nextStep, lastSentAt: new Date().toISOString(), lastEmailBody: followUpBody });
        let emailSent = false;
        if (lead.contactEmail && hasEmailProvider) {
          emailSent = await sendEmail(env, lead.contactEmail, `Following up — ${lead.companyName}`, buildOutreachEmail(lead.contactName, lead.companyName, followUpBody));
          if (emailSent) emailed++;
        }
        await blink.db.outreachAnalytics.create({
          id: crypto.randomUUID(), userId, sequenceId: seq.id, leadId: seq.leadId,
          step: nextStep, eventType: "sent",
          metadata: JSON.stringify({ followUp: true, score, emailSent }),
        });
        advanced++;
      } else {
        await blink.db.outreachSequences.update(seq.id, { status: "dead" });
      }
    }

    return c.json({ success: true, advanced, emailed, message: `Advanced ${advanced} high-score sequences, ${emailed} real follow-up emails sent.` });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// ─── Sub-routes ───────────────────────────────────────────────────────────────
app.route("/analytics", analyticsApp);
app.route("/affiliates", affiliatesApp);
app.route("/reminders", remindersApp);
app.route("/webhooks/email", emailWebhookApp);
app.route("/preview", previewApp);

app.route("/stripe", stripeApp);
app.post("/webhooks/stripe", (c) => {
  const url = new URL(c.req.url);
  url.pathname = "/webhook";
  const forwarded = new Request(url.toString(), {
    method: c.req.method,
    headers: c.req.raw.headers,
    body: c.req.raw.body,
    // @ts-expect-error duplex required by Node/Undici when forwarding request streams
    duplex: "half",
  });
  return stripeApp.fetch(forwarded, c.env);
});
app.route("/health", healthApp);
app.route("/optin", optinApp);
app.route("/optins", optinsAdminApp);
app.route("/cron", cronRoutes);

export default app;
