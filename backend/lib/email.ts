// Email utilities — SendGrid primary, Resend fallback
import { getPublicAppUrl } from "./config.js";

const DEFAULT_FROM_ADDRESS = "amber@aimhighai.io";
const RESEND_FALLBACK_FROM = "onboarding@resend.dev";
const FROM_NAME = "AImHighAI";

/** Resolve the public site URL dynamically per call. */
export function getSiteUrl(env?: Record<string, string | undefined>): string {
  return getPublicAppUrl(env);
}

/** Backwards-compatible static snapshot of the public site URL. */
export const SITE_URL = getPublicAppUrl();

/** Resolve the sender address dynamically per call (defaults to amber@aimhighai.io). */
export function getFromAddress(env?: Record<string, string | undefined>): string {
  const configured = (env?.EMAIL_FROM_ADDRESS ?? process.env.EMAIL_FROM_ADDRESS ?? "").trim();
  return configured || DEFAULT_FROM_ADDRESS;
}

/** Escape untrusted text before interpolating it into HTML email templates. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendEmail(
  env: Record<string, string>,
  to: string,
  subject: string,
  html: string
): Promise<boolean> {
  if (!to) return false;
  const sgKey = env.SENDGRID_API_KEY || "";
  const resendKey = env.RESEND_API_KEY || "";
  const fromAddress = getFromAddress(env);
  const hasExplicitFrom = Boolean((env.EMAIL_FROM_ADDRESS ?? process.env.EMAIL_FROM_ADDRESS ?? "").trim());

  if (sgKey) {
    try {
      const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${sgKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: { email: fromAddress, name: FROM_NAME },
          subject,
          content: [{ type: "text/html", value: html }],
        }),
      });
      if (res.status === 202) return true;
      console.error("SendGrid failed:", res.status, await res.text().catch(() => ""));
    } catch (e) {
      console.error("SendGrid error:", e);
    }
  }

  if (resendKey) {
    try {
      const sendViaResend = (from: string) =>
        fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: `${FROM_NAME} <${from}>`, to: [to], subject, html }),
        });

      const res = await sendViaResend(fromAddress);
      if (res.ok) return true;
      const errText = await res.text().catch(() => "");
      // If using default custom domain before DNS verification completes in Resend,
      // fall back cleanly to Resend's built-in onboarding sender.
      if (!hasExplicitFrom && res.status === 403 && fromAddress !== RESEND_FALLBACK_FROM) {
        const retryRes = await sendViaResend(RESEND_FALLBACK_FROM);
        if (retryRes.ok) return true;
        console.error("Resend fallback failed:", retryRes.status, await retryRes.text().catch(() => ""));
      } else {
        console.error("Resend failed:", res.status, errText);
      }
    } catch (e) {
      console.error("Resend error:", e);
    }
  }

  return false;
}

export function buildOutreachEmail(
  contactName: string,
  companyName: string,
  emailBody: string,
  env?: Record<string, string | undefined>
): string {
  const siteUrl = getSiteUrl(env);
  const safeName = escapeHtml((contactName || "").trim() || "there");
  const safeCompany = escapeHtml((companyName || "").trim());
  const normalizedBody = String(emailBody ?? "").replace(/\r\n?/g, "\n");
  const paragraphs = normalizedBody
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  const safeSiteUrl = escapeHtml(siteUrl);
  const safeSiteLabel = escapeHtml(siteUrl.replace(/^https?:\/\//, ""));
  const companyLine = safeCompany ? `<p style="color:#666;font-size:12px;margin:0 0 12px">Prepared for ${safeCompany}</p>` : "";

  return `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6">
  <p>Hi ${safeName},</p>
  ${companyLine}${paragraphs}
  <hr style="border:none;border-top:1px solid #eee;margin:20px 0"/>
  <p style="color:#888;font-size:12px">— AImHighAI Acquisition Engine<br/><a href="${safeSiteUrl}" style="color:#0D9488">${safeSiteLabel}</a></p>
</div>`;
}
