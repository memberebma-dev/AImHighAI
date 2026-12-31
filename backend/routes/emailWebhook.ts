import { createHmac, timingSafeEqual, verify as cryptoVerify } from "node:crypto";
import { Hono } from "hono";
import { serverDb } from "../lib/db.js";

const emailWebhookApp = new Hono<{ Bindings: Record<string, string> }>();

export const WEBHOOK_TIMESTAMP_TOLERANCE_SEC = 300;

export interface WebhookVerifyResult {
  ok: boolean;
  reason?: string;
}

export function isProductionEnv(env?: Record<string, string | undefined>): boolean {
  const nodeEnv = env?.NODE_ENV ?? process.env.NODE_ENV;
  const vercel = env?.VERCEL ?? process.env.VERCEL;
  return nodeEnv === "production" || vercel === "1";
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function parseUnixTimestamp(ts?: string | null): number | null {
  if (!ts) return null;
  const trimmed = ts.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) return null;
  return parsed;
}

export function computeResendSignature(
  secret: string,
  svixId: string,
  svixTimestamp: string,
  rawBody: string
): string {
  const keyBytes = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice("whsec_".length), "base64")
    : Buffer.from(secret, "utf8");
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  return createHmac("sha256", keyBytes).update(signedContent, "utf8").digest("base64");
}

export function verifyResendSignature(params: {
  secret: string;
  rawBody: string;
  svixId?: string | null;
  svixTimestamp?: string | null;
  svixSignature?: string | null;
  nowMs?: number;
  toleranceSeconds?: number;
}): WebhookVerifyResult {
  const { secret, rawBody, svixId, svixTimestamp, svixSignature } = params;
  if (!secret) return { ok: false, reason: "Missing webhook secret" };
  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "Missing Svix signature headers" };
  }

  const tsSec = parseUnixTimestamp(svixTimestamp);
  if (tsSec === null) return { ok: false, reason: "Invalid Svix timestamp" };

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const tolerance = params.toleranceSeconds ?? WEBHOOK_TIMESTAMP_TOLERANCE_SEC;
  if (Math.abs(nowSec - tsSec) > tolerance) {
    return { ok: false, reason: "Svix timestamp outside tolerance window" };
  }

  const expected = computeResendSignature(secret, svixId, svixTimestamp, rawBody);
  const candidates = svixSignature.trim().split(/\s+/);
  for (const entry of candidates) {
    const commaIdx = entry.indexOf(",");
    if (commaIdx <= 0) continue;
    const version = entry.slice(0, commaIdx);
    const sig = entry.slice(commaIdx + 1);
    if (version === "v1" && sig && safeEqual(sig, expected)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Invalid Svix signature" };
}

function normalizeEcdsaPublicKey(key: string): string | null {
  const trimmed = key.trim();
  if (trimmed.startsWith("-----BEGIN PUBLIC KEY-----")) return trimmed;
  if (/^MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE[A-Za-z0-9+/=]+$/.test(trimmed)) {
    const lines = trimmed.match(/.{1,64}/g)?.join("\n") || trimmed;
    return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
  }
  return null;
}

export function verifySendGridSignature(params: {
  secret: string;
  rawBody: string;
  signature?: string | null;
  timestamp?: string | null;
  authorization?: string | null;
  webhookSecretHeader?: string | null;
  nowMs?: number;
  toleranceSeconds?: number;
}): WebhookVerifyResult {
  const { secret, rawBody, signature, timestamp, authorization, webhookSecretHeader } = params;
  if (!secret) return { ok: false, reason: "Missing webhook secret" };

  // Support Bearer token / shared secret header authentication.
  if (authorization) {
    const bearer = authorization.replace(/^Bearer\s+/i, "").trim();
    if (/^Bearer\s+/i.test(authorization) && bearer && safeEqual(bearer, secret)) {
      return { ok: true };
    }
    if (!signature) return { ok: false, reason: "Invalid Authorization token" };
  }
  if (webhookSecretHeader) {
    if (safeEqual(webhookSecretHeader.trim(), secret)) return { ok: true };
    if (!signature) return { ok: false, reason: "Invalid webhook secret header" };
  }

  if (!signature) {
    return { ok: false, reason: "Missing SendGrid webhook signature" };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const tolerance = params.toleranceSeconds ?? WEBHOOK_TIMESTAMP_TOLERANCE_SEC;
  if (timestamp) {
    const tsSec = parseUnixTimestamp(timestamp);
    if (tsSec === null) return { ok: false, reason: "Invalid SendGrid timestamp" };
    if (Math.abs(nowSec - tsSec) > tolerance) {
      return { ok: false, reason: "SendGrid timestamp outside tolerance window" };
    }
  }

  const pemKey = normalizeEcdsaPublicKey(secret);
  if (pemKey) {
    if (!timestamp) return { ok: false, reason: "Missing SendGrid timestamp header" };
    try {
      const payload = Buffer.from(`${timestamp}${rawBody}`, "utf8");
      const sigBuf = Buffer.from(signature.trim(), "base64");
      const valid = cryptoVerify("sha256", payload, pemKey, sigBuf);
      return valid ? { ok: true } : { ok: false, reason: "Invalid SendGrid ECDSA signature" };
    } catch {
      return { ok: false, reason: "Invalid SendGrid ECDSA signature" };
    }
  }

  const signedPayload = `${timestamp ?? ""}${rawBody}`;
  const expectedBase64 = createHmac("sha256", secret).update(signedPayload, "utf8").digest("base64");
  const expectedHex = createHmac("sha256", secret).update(signedPayload, "utf8").digest("hex");
  const trimmedSig = signature.trim();
  if (safeEqual(trimmedSig, expectedBase64) || safeEqual(trimmedSig, expectedHex)) {
    return { ok: true };
  }

  return { ok: false, reason: "Invalid SendGrid HMAC signature" };
}

// SendGrid Event Webhook -> real outreach engagement tracking (opens/clicks/bounces).
// Configure in SendGrid: Settings > Mail Settings > Event Webhook, HTTP POST URL = <backend>/webhooks/email/sendgrid
const SENDGRID_EVENT_MAP: Record<string, string> = {
  open: "opened",
  click: "clicked",
  bounce: "bounced",
  dropped: "dropped",
  spamreport: "spam_report",
  unsubscribe: "unsubscribed",
};

emailWebhookApp.post("/sendgrid", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  const rawBody = await c.req.text();
  const secret = (env.SENDGRID_WEBHOOK_SECRET || env.SENDGRID_WEBHOOK_PUBLIC_KEY || "").trim();

  if (!secret) {
    if (isProductionEnv(env)) {
      return c.json({ error: "SendGrid webhook secret is not configured" }, 503);
    }
  } else {
    const verified = verifySendGridSignature({
      secret,
      rawBody,
      signature: c.req.header("x-twilio-email-event-webhook-signature"),
      timestamp: c.req.header("x-twilio-email-event-webhook-timestamp"),
      authorization: c.req.header("authorization"),
      webhookSecretHeader: c.req.header("x-webhook-secret"),
    });
    if (!verified.ok) {
      return c.json({ error: verified.reason || "Invalid webhook signature" }, 401);
    }
  }

  let events: any[];
  try {
    events = JSON.parse(rawBody) as any[];
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const blink = serverDb(env);
  try {
    let recorded = 0;
    for (const event of Array.isArray(events) ? events : []) {
      const mapped = SENDGRID_EVENT_MAP[event.event];
      if (!mapped || !event.email) continue;
      const leads = (await blink.db.leads.list({ where: { contactEmail: event.email }, limit: 1 })) as any[];
      const lead = leads[0];
      if (!lead) continue;
      const seqs = (await blink.db.outreachSequences.list({ where: { leadId: lead.id, userId: lead.userId }, limit: 1 })) as any[];
      const seq = seqs[0];
      await blink.db.outreachAnalytics.create({
        id: crypto.randomUUID(),
        userId: lead.userId,
        sequenceId: seq?.id || "",
        leadId: lead.id,
        step: seq?.step || 1,
        eventType: mapped,
        metadata: JSON.stringify({ source: "sendgrid", raw: event.event }),
      });
      recorded++;
    }
    return c.json({ received: true, recorded });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// Resend webhook -> same engagement tracking, for accounts using Resend as the email fallback.
// Configure in Resend: Webhooks, endpoint = <backend>/webhooks/email/resend
const RESEND_EVENT_MAP: Record<string, string> = {
  "email.opened": "opened",
  "email.clicked": "clicked",
  "email.bounced": "bounced",
  "email.complained": "spam_report",
};

emailWebhookApp.post("/resend", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  const rawBody = await c.req.text();
  const secret = (env.RESEND_WEBHOOK_SECRET || "").trim();

  if (!secret) {
    if (isProductionEnv(env)) {
      return c.json({ error: "Resend webhook secret is not configured" }, 503);
    }
  } else {
    const verified = verifyResendSignature({
      secret,
      rawBody,
      svixId: c.req.header("svix-id"),
      svixTimestamp: c.req.header("svix-timestamp"),
      svixSignature: c.req.header("svix-signature"),
    });
    if (!verified.ok) {
      return c.json({ error: verified.reason || "Invalid webhook signature" }, 401);
    }
  }

  let body: any;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const blink = serverDb(env);
  try {
    const mapped = RESEND_EVENT_MAP[body.type];
    const email = body.data?.to?.[0];
    if (!mapped || !email) return c.json({ received: true, recorded: 0 });
    const leads = (await blink.db.leads.list({ where: { contactEmail: email }, limit: 1 })) as any[];
    const lead = leads[0];
    if (!lead) return c.json({ received: true, recorded: 0 });
    const seqs = (await blink.db.outreachSequences.list({ where: { leadId: lead.id, userId: lead.userId }, limit: 1 })) as any[];
    const seq = seqs[0];
    await blink.db.outreachAnalytics.create({
      id: crypto.randomUUID(),
      userId: lead.userId,
      sequenceId: seq?.id || "",
      leadId: lead.id,
      step: seq?.step || 1,
      eventType: mapped,
      metadata: JSON.stringify({ source: "resend", raw: body.type }),
    });
    return c.json({ received: true, recorded: 1 });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

export default emailWebhookApp;
