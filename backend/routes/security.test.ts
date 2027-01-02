import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import {
  optinApp,
  OPTIN_RATE_LIMIT_MAX,
  OPTIN_RATE_LIMIT_WINDOW_MS,
  checkOptinRateLimit,
  extractClientIp,
  resetOptinRateLimit,
} from "./optin.js";
import emailWebhookApp, {
  computeResendSignature,
  verifyResendSignature,
  verifySendGridSignature,
} from "./emailWebhook.js";
import affiliatesApp from "./affiliates.js";
import analyticsApp from "./analytics.js";

beforeEach(() => {
  resetOptinRateLimit();
});

// ─── 1. /api/optin Sliding-Window IP Rate Limiter ─────────────────────────────

test("optin rate limiter allows 10 requests and blocks the 11th within 60s", () => {
  const ip = "203.0.113.42";
  const baseNow = 1_700_000_000_000;

  for (let i = 0; i < OPTIN_RATE_LIMIT_MAX; i++) {
    const res = checkOptinRateLimit(ip, { now: baseNow + i * 100 });
    assert.equal(res.allowed, true, `request #${i + 1} should be allowed`);
    assert.equal(res.remaining, OPTIN_RATE_LIMIT_MAX - (i + 1));
  }

  const blocked = checkOptinRateLimit(ip, { now: baseNow + 2_000 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds > 0 && blocked.retryAfterSeconds <= 60);

  // Different IP is unaffected
  const otherIp = checkOptinRateLimit("198.51.100.7", { now: baseNow + 2_000 });
  assert.equal(otherIp.allowed, true);

  // After the sliding window passes, requests are allowed again
  const afterWindow = checkOptinRateLimit(ip, { now: baseNow + OPTIN_RATE_LIMIT_WINDOW_MS + 1 });
  assert.equal(afterWindow.allowed, true);
});

test("extractClientIp prioritizes x-forwarded-for first hop then x-real-ip", () => {
  const xffHeaders = new Headers({
    "x-forwarded-for": "198.51.100.10, 10.0.0.1",
    "x-real-ip": "192.0.2.5",
  });
  assert.equal(extractClientIp((k) => xffHeaders.get(k)), "198.51.100.10");

  const realIpHeaders = new Headers({ "x-real-ip": "192.0.2.5" });
  assert.equal(extractClientIp((k) => realIpHeaders.get(k)), "192.0.2.5");

  const emptyHeaders = new Headers();
  assert.equal(extractClientIp((k) => emptyHeaders.get(k)), "unknown");
});

test("POST /optin enforces 10 req/60s per IP and returns HTTP 429 with Retry-After", async () => {
  // Use honeypot payload so requests return 200 without touching Supabase/Treg.
  const payload = JSON.stringify({
    email: "bot@example.com",
    magnet: "lead-leak-audit",
    consent: true,
    hp_extra: "honeypot-filled",
  });

  for (let i = 0; i < OPTIN_RATE_LIMIT_MAX; i++) {
    const req = new Request("http://localhost/", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.99, 10.0.0.1",
      },
      body: payload,
    });
    const res = await optinApp.fetch(req, {});
    assert.equal(res.status, 200, `request #${i + 1} should succeed`);
  }

  const req11 = new Request("http://localhost/", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.99, 10.0.0.1",
    },
    body: payload,
  });
  const res11 = await optinApp.fetch(req11, {});
  assert.equal(res11.status, 429);
  const retryAfter = Number(res11.headers.get("retry-after"));
  assert.ok(Number.isFinite(retryAfter) && retryAfter > 0, "Retry-After header must be positive integer seconds");

  // Another IP still succeeds
  const otherReq = new Request("http://localhost/", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-real-ip": "198.51.100.55",
    },
    body: payload,
  });
  const otherRes = await optinApp.fetch(otherReq, {});
  assert.equal(otherRes.status, 200);
});

// ─── 2. Resend (Svix) Webhook Signature Verification ──────────────────────────

test("verifyResendSignature accepts valid Svix HMAC-SHA256 signatures and rejects tampered/stale ones", () => {
  const secret = "whsec_" + Buffer.from("super-secret-resend-signing-key").toString("base64");
  const nowMs = 1_700_000_000_000;
  const ts = String(Math.floor(nowMs / 1000));
  const id = "msg_2f9a8b7c6d5e4";
  const body = JSON.stringify({ type: "email.opened", data: { to: ["lead@example.com"] } });
  const validSig = computeResendSignature(secret, id, ts, body);

  // Single valid signature passes
  assert.equal(
    verifyResendSignature({
      secret,
      rawBody: body,
      svixId: id,
      svixTimestamp: ts,
      svixSignature: `v1,${validSig}`,
      nowMs,
    }).ok,
    true
  );

  // Multi-signature header containing valid signature passes (key rotation)
  assert.equal(
    verifyResendSignature({
      secret,
      rawBody: body,
      svixId: id,
      svixTimestamp: ts,
      svixSignature: `v1,invalidSig== v1,${validSig}`,
      nowMs,
    }).ok,
    true
  );

  // Tampered payload fails
  assert.equal(
    verifyResendSignature({
      secret,
      rawBody: body.replace("lead@example.com", "spoof@example.com"),
      svixId: id,
      svixTimestamp: ts,
      svixSignature: `v1,${validSig}`,
      nowMs,
    }).ok,
    false
  );

  // Wrong secret fails
  assert.equal(
    verifyResendSignature({
      secret: "whsec_" + Buffer.from("wrong-secret").toString("base64"),
      rawBody: body,
      svixId: id,
      svixTimestamp: ts,
      svixSignature: `v1,${validSig}`,
      nowMs,
    }).ok,
    false
  );

  // Stale timestamp (>5 minutes old) fails
  const staleTs = String(Math.floor(nowMs / 1000) - 301);
  const staleSig = computeResendSignature(secret, id, staleTs, body);
  assert.equal(
    verifyResendSignature({
      secret,
      rawBody: body,
      svixId: id,
      svixTimestamp: staleTs,
      svixSignature: `v1,${staleSig}`,
      nowMs,
    }).ok,
    false
  );

  // Missing headers fail
  assert.equal(
    verifyResendSignature({
      secret,
      rawBody: body,
      svixId: null,
      svixTimestamp: ts,
      svixSignature: `v1,${validSig}`,
      nowMs,
    }).ok,
    false
  );
});

test("POST /webhooks/email/resend fails closed (503) in production when unconfigured and returns 401 on invalid signature", async () => {
  const body = JSON.stringify({ type: "email.opened", data: { to: ["lead@example.com"] } });

  // Unconfigured in production (NODE_ENV=production) -> 503
  const prodRes = await emailWebhookApp.fetch(
    new Request("http://localhost/resend", { method: "POST", body }),
    { NODE_ENV: "production" }
  );
  assert.equal(prodRes.status, 503);

  // Unconfigured in Vercel production (VERCEL=1) -> 503
  const vercelRes = await emailWebhookApp.fetch(
    new Request("http://localhost/resend", { method: "POST", body }),
    { VERCEL: "1" }
  );
  assert.equal(vercelRes.status, 503);

  // Configured secret + missing/bad signature -> 401
  const secret = "whsec_" + Buffer.from("prod-resend-secret").toString("base64");
  const badSigRes = await emailWebhookApp.fetch(
    new Request("http://localhost/resend", {
      method: "POST",
      headers: {
        "svix-id": "msg_123",
        "svix-timestamp": String(Math.floor(Date.now() / 1000)),
        "svix-signature": "v1,forgedsignature",
      },
      body,
    }),
    { RESEND_WEBHOOK_SECRET: secret, NODE_ENV: "production" }
  );
  assert.equal(badSigRes.status, 401);
});

// ─── 3. SendGrid Webhook Signature Verification ───────────────────────────────

test("verifySendGridSignature supports ECDSA, HMAC-SHA256, and Bearer token verification", () => {
  const nowMs = 1_700_000_000_000;
  const ts = String(Math.floor(nowMs / 1000));
  const rawBody = JSON.stringify([{ event: "open", email: "lead@example.com" }]);

  // 1) ECDSA P-256 (SendGrid Signed Event Webhook)
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pemPub = publicKey.export({ type: "spki", format: "pem" }).toString();
  const ecdsaSig = cryptoSign("sha256", Buffer.from(`${ts}${rawBody}`, "utf8"), privateKey).toString("base64");

  assert.equal(
    verifySendGridSignature({ secret: pemPub, rawBody, signature: ecdsaSig, timestamp: ts, nowMs }).ok,
    true
  );
  assert.equal(
    verifySendGridSignature({ secret: pemPub, rawBody: rawBody + " ", signature: ecdsaSig, timestamp: ts, nowMs }).ok,
    false
  );

  // 2) Shared secret HMAC-SHA256
  const sharedSecret = "sg_shared_secret_123";
  const hmacSig = createHmac("sha256", sharedSecret).update(`${ts}${rawBody}`, "utf8").digest("base64");
  assert.equal(
    verifySendGridSignature({ secret: sharedSecret, rawBody, signature: hmacSig, timestamp: ts, nowMs }).ok,
    true
  );
  assert.equal(
    verifySendGridSignature({ secret: sharedSecret, rawBody, signature: "bad-sig", timestamp: ts, nowMs }).ok,
    false
  );

  // 3) Bearer authorization header
  assert.equal(
    verifySendGridSignature({ secret: sharedSecret, rawBody, authorization: `Bearer ${sharedSecret}`, nowMs }).ok,
    true
  );
  assert.equal(
    verifySendGridSignature({ secret: sharedSecret, rawBody, authorization: "Bearer wrong", nowMs }).ok,
    false
  );
});

test("POST /webhooks/email/sendgrid fails closed (503) in production when unconfigured and returns 401 on bad signature", async () => {
  const body = JSON.stringify([{ event: "open", email: "lead@example.com" }]);

  const prodRes = await emailWebhookApp.fetch(
    new Request("http://localhost/sendgrid", { method: "POST", body }),
    { VERCEL: "1" }
  );
  assert.equal(prodRes.status, 503);

  const badSigRes = await emailWebhookApp.fetch(
    new Request("http://localhost/sendgrid", {
      method: "POST",
      headers: { "x-twilio-email-event-webhook-signature": "forged" },
      body,
    }),
    { SENDGRID_WEBHOOK_SECRET: "real-secret", NODE_ENV: "production" }
  );
  assert.equal(badSigRes.status, 401);
});

// ─── 4. Affiliate /track Auth Guard & Analytics Auth Guard ────────────────────

test("POST /affiliates/track rejects unauthenticated callers with 401", async () => {
  const req = new Request("http://localhost/track", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ referralCode: "FAKE100", amount: 999999 }),
  });
  const res = await affiliatesApp.fetch(req, {});
  assert.equal(res.status, 401);
  const json = (await res.json()) as { error?: string };
  assert.match(json.error || "", /Unauthorized/i);
});

test("GET /analytics rejects unauthenticated callers with 401", async () => {
  const req = new Request("http://localhost/", { method: "GET" });
  const res = await analyticsApp.fetch(req, {});
  assert.equal(res.status, 401);
});
