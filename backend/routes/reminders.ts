import { Hono } from "hono";
import { serverDb } from "../lib/db.js";
import { sendEmail, escapeHtml, getSiteUrl } from "../lib/email.js";
import { requireUserId } from "../lib/auth.js";

const remindersApp = new Hono<{ Bindings: Record<string, string> }>();

remindersApp.post("/run", async (c) => {
  const env = c.env as Record<string, string>;
  let userId: string;
  try {
    userId = await requireUserId(env, c.req.header("Authorization") || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  const blink = serverDb(env);
  const hasEmailProvider = !!(env.SENDGRID_API_KEY || env.RESEND_API_KEY);
  const siteUrl = getSiteUrl(env);
  const safeSiteUrl = escapeHtml(siteUrl);
  const safeSiteLabel = escapeHtml(siteUrl.replace(/^https?:\/\//, ""));

  try {
    const openInvoices = await blink.db.invoices.list({ where: { userId, status: "open" } }) as any[];
    let processed = 0; let emailsSent = 0;

    for (const inv of openInvoices) {
      const existing = await blink.db.invoiceReminders.list({ where: { invoiceId: inv.id, userId } }) as any[];
      const ageHours = (Date.now() - new Date(inv.createdAt).getTime()) / 3600000;
      let level = 1; let reminderType = "initial";
      if (ageHours > 168) { level = 3; reminderType = "final_notice"; }
      else if (ageHours > 72) { level = 2; reminderType = "follow_up"; }
      // A row at this level in ANY non-failed terminal state (sent, or already
      // recorded as skipped for lack of contact info) blocks re-creating it —
      // not just "sent" — otherwise leads with no email/provider accumulate an
      // unbounded stack of duplicate "pending" rows on every run.
      const alreadyHandledAtLevel = existing.some((r: any) => r.escalationLevel === level && r.status !== "failed");
      if (alreadyHandledAtLevel) continue;

      const reminderId = crypto.randomUUID();
      const leads = await blink.db.leads.list({ where: { id: inv.leadId, userId }, limit: 1 }) as any[];
      const lead = leads[0];

      if (lead?.contactEmail && hasEmailProvider) {
        await blink.db.invoiceReminders.create({ id: reminderId, userId, invoiceId: inv.id, reminderType, status: "pending", escalationLevel: level });
        const offerName = lead.offerName || "AImHighAI Service Plan";
        const safeContactName = escapeHtml(lead.contactName || "there");
        const safeOfferName = escapeHtml(offerName);
        const safeCompanyName = escapeHtml(lead.companyName || "");
        const formattedAmount = Number(inv.amount).toLocaleString();
        const subjects: Record<number, string> = {
          1: `Invoice ready — $${formattedAmount} | ${lead.companyName || offerName}`,
          2: `Follow-up: Outstanding invoice for ${lead.companyName || offerName}`,
          3: `Final Notice: Overdue invoice — action required`,
        };
        const footer = `<hr style="border:none;border-top:1px solid #eee;margin:20px 0"/><p style="color:#888;font-size:12px">— AImHighAI<br/><a href="${safeSiteUrl}" style="color:#0D9488">${safeSiteLabel}</a></p>`;
        const bodies: Record<number, string> = {
          1: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p>Your <strong>${safeOfferName}</strong> invoice${safeCompanyName ? ` for ${safeCompanyName}` : ""} of <strong>$${formattedAmount}</strong> is ready.</p>${footer}</div>`,
          2: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p>Follow-up on your outstanding <strong>${safeOfferName}</strong> invoice of <strong>$${formattedAmount}</strong>. Services are on hold pending payment.</p>${footer}</div>`,
          3: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6"><p>Hi ${safeContactName},</p><p><strong>Final Notice:</strong> Your <strong>${safeOfferName}</strong> invoice of <strong>$${formattedAmount}</strong> is overdue. Pay within 24h or your slot will be reassigned.</p>${footer}</div>`,
        };
        const sent = await sendEmail(env, lead.contactEmail, subjects[level] || subjects[1], bodies[level] || bodies[1]);
        await blink.db.invoiceReminders.update(reminderId, { status: sent ? "sent" : "failed", sentAt: new Date().toISOString() });
        if (sent) emailsSent++;
      } else {
        // No usable email path — record it as skipped so it doesn't get re-attempted
        // every run, but don't count it as processed/sent activity.
        await blink.db.invoiceReminders.create({ id: reminderId, userId, invoiceId: inv.id, reminderType, status: "skipped", escalationLevel: level });
        continue;
      }
      processed++;
    }
    return c.json({ success: true, processed, emailsSent, message: `Processed ${processed} reminders, ${emailsSent} emails sent.` });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

remindersApp.get("/", async (c) => {
  const env = c.env as Record<string, string>;
  let userId: string;
  try {
    userId = await requireUserId(env, c.req.header("Authorization") || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  const blink = serverDb(env);
  try {
    const reminders = await blink.db.invoiceReminders.list({ where: { userId }, orderBy: { createdAt: "desc" }, limit: 100 });
    return c.json(reminders);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

export default remindersApp;
