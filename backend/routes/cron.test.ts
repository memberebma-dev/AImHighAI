import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cronRoutes,
  createCronRoutes,
  extractBearerToken,
  safeCompareSecret,
  verifyCronAuth,
  isDryRunRequest,
  computeInvoiceEscalation,
  buildInvoiceReminderEmail,
  type PipelineTickResult,
} from "./cron.js";
import type { Db } from "../../shared/dbAdapter.js";

function createMockDb(initial?: {
  invoices?: any[];
  invoiceReminders?: any[];
  leads?: any[];
  leadScores?: any[];
  outreachSequences?: any[];
  outreachAnalytics?: any[];
}) {
  const store: Record<string, any[]> = {
    invoices: [...(initial?.invoices ?? [])],
    invoiceReminders: [...(initial?.invoiceReminders ?? [])],
    leads: [...(initial?.leads ?? [])],
    leadScores: [...(initial?.leadScores ?? [])],
    outreachSequences: [...(initial?.outreachSequences ?? [])],
    outreachAnalytics: [...(initial?.outreachAnalytics ?? [])],
  };

  const mutations: Array<{ table: string; op: "create" | "update" | "delete"; payload: any }> = [];

  const matchesWhere = (row: any, where?: Record<string, any>) => {
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => (v === undefined ? true : row[k] === v));
  };

  const makeMockTable = (table: string) => ({
    async list(opts?: { where?: Record<string, any>; limit?: number }) {
      const rows = (store[table] ?? []).filter((r) => matchesWhere(r, opts?.where));
      return opts?.limit ? rows.slice(0, opts.limit) : rows;
    },
    async count(opts?: { where?: Record<string, any> }) {
      return (store[table] ?? []).filter((r) => matchesWhere(r, opts?.where)).length;
    },
    async create(row: Record<string, unknown>) {
      mutations.push({ table, op: "create", payload: row });
      store[table] = store[table] ?? [];
      store[table].push({ ...row });
      return row;
    },
    async update(id: string, patch: Record<string, unknown>) {
      mutations.push({ table, op: "update", payload: { id, ...patch } });
      const idx = (store[table] ?? []).findIndex((r) => r.id === id);
      if (idx >= 0) {
        store[table][idx] = { ...store[table][idx], ...patch };
        return store[table][idx];
      }
      return { id, ...patch };
    },
    async delete(id: string) {
      mutations.push({ table, op: "delete", payload: { id } });
      store[table] = (store[table] ?? []).filter((r) => r.id !== id);
    },
  });

  const db = {
    invoices: makeMockTable("invoices"),
    invoiceReminders: makeMockTable("invoiceReminders"),
    leads: makeMockTable("leads"),
    leadScores: makeMockTable("leadScores"),
    outreachSequences: makeMockTable("outreachSequences"),
    outreachAnalytics: makeMockTable("outreachAnalytics"),
  } as unknown as Db;

  return { db, store, mutations };
}

// ─── 1. Pure Auth & Guard Helpers ─────────────────────────────────────────────

test("extractBearerToken parses strict Bearer tokens and rejects malformed headers", () => {
  assert.equal(extractBearerToken("Bearer my-secret-token"), "my-secret-token");
  assert.equal(extractBearerToken("bearer   padded-token  "), "padded-token");
  assert.equal(extractBearerToken("Basic dXNlcjpwYXNz"), null);
  assert.equal(extractBearerToken("Bearer "), null);
  assert.equal(extractBearerToken("Bearer token with spaces"), null);
  assert.equal(extractBearerToken(null), null);
  assert.equal(extractBearerToken(""), null);
});

test("safeCompareSecret performs constant-time comparison across matching and non-matching inputs", () => {
  assert.equal(safeCompareSecret("cron_secret_123", "cron_secret_123"), true);
  assert.equal(safeCompareSecret("cron_secret_123", "cron_secret_124"), false);
  assert.equal(safeCompareSecret("short", "much_longer_secret"), false);
  assert.equal(safeCompareSecret("", ""), false);
});

test("verifyCronAuth fails closed (503) when CRON_SECRET is missing and returns 401 on bad tokens", () => {
  const missingProd = verifyCronAuth({
    authorization: "Bearer anything",
    env: { CRON_SECRET: "", NODE_ENV: "production" },
  });
  assert.deepEqual(missingProd, {
    ok: false,
    status: 503,
    error: "CRON_SECRET is not configured in production",
  });

  const missingVercel = verifyCronAuth({
    authorization: null,
    env: { CRON_SECRET: "", VERCEL: "1" },
  });
  assert.equal(missingVercel.ok, false);
  if (!missingVercel.ok) assert.equal(missingVercel.status, 503);

  const badToken = verifyCronAuth({
    authorization: "Bearer wrong-token",
    env: { CRON_SECRET: "real-cron-secret", NODE_ENV: "production" },
  });
  assert.deepEqual(badToken, { ok: false, status: 401, error: "Unauthorized" });

  const goodToken = verifyCronAuth({
    authorization: "Bearer real-cron-secret",
    env: { CRON_SECRET: "real-cron-secret", NODE_ENV: "production" },
  });
  assert.deepEqual(goodToken, { ok: true });
});

test("isDryRunRequest recognizes query params and POST body flags", () => {
  assert.equal(isDryRunRequest("1"), true);
  assert.equal(isDryRunRequest("true"), true);
  assert.equal(isDryRunRequest("0"), false);
  assert.equal(isDryRunRequest(undefined, true), true);
  assert.equal(isDryRunRequest(undefined, false), false);
});

test("computeInvoiceEscalation maps invoice age to escalation levels cleanly", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  // 12 hours old -> not yet eligible
  assert.equal(computeInvoiceEscalation("2027-01-01T00:00:00Z", now), null);
  // 36 hours old -> level 1 initial
  assert.equal(computeInvoiceEscalation("2026-12-31T00:00:00Z", now)?.level, 1);
  // 96 hours old -> level 2 follow_up
  assert.equal(computeInvoiceEscalation("2026-12-28T12:00:00Z", now)?.level, 2);
  // 200 hours old -> level 3 final_notice
  assert.equal(computeInvoiceEscalation("2026-12-24T04:00:00Z", now)?.level, 3);
});

test("buildInvoiceReminderEmail escapes untrusted fields in HTML output", () => {
  const { html, subject } = buildInvoiceReminderEmail({
    level: 2,
    amount: 497,
    contactName: '<script>alert("xss")</script>',
    companyName: "Ace & Sons Plumbing",
    offerName: "Missed-call text-back",
    env: { APP_URL: "https://www.aimhighai.io" },
  });
  assert.match(subject, /Ace & Sons Plumbing/);
  assert.ok(!html.includes("<script>"), "HTML must escape raw script tags");
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("https://www.aimhighai.io"));
});

// ─── 2. HTTP Route Auth Tests (GET & POST /pipeline-tick) ─────────────────────

test("GET and POST /pipeline-tick fail closed with 503 when CRON_SECRET is missing in production", async () => {
  for (const method of ["GET", "POST"] as const) {
    const res = await cronRoutes.fetch(
      new Request("http://localhost/pipeline-tick", {
        method,
        headers: { Authorization: "Bearer spoofed" },
      }),
      { CRON_SECRET: "", NODE_ENV: "production" }
    );
    assert.equal(res.status, 503, `${method} must return 503 when CRON_SECRET is missing`);
    const body = (await res.json()) as { ok: boolean; error: string };
    assert.equal(body.ok, false);
    assert.match(body.error, /CRON_SECRET/i);
  }
});

test("GET and POST /pipeline-tick return 401 when Bearer token is missing or invalid", async () => {
  const env = { CRON_SECRET: "super-secret-cron-key", NODE_ENV: "production" };

  const missingHeaderRes = await cronRoutes.fetch(
    new Request("http://localhost/pipeline-tick", { method: "GET" }),
    env
  );
  assert.equal(missingHeaderRes.status, 401);

  const wrongTokenRes = await cronRoutes.fetch(
    new Request("http://localhost/pipeline-tick", {
      method: "GET",
      headers: { Authorization: "Bearer wrong-cron-key" },
    }),
    env
  );
  assert.equal(wrongTokenRes.status, 401);

  const wrongPostRes = await cronRoutes.fetch(
    new Request("http://localhost/pipeline-tick", {
      method: "POST",
      headers: { Authorization: "Basic dXNlcjpwYXNz" },
    }),
    env
  );
  assert.equal(wrongPostRes.status, 401);
});

test("GET /pipeline-tick?dryRun=1 with valid Bearer token returns 200 structured summary", async () => {
  const env = { CRON_SECRET: "valid-cron-token", NODE_ENV: "production" };
  const res = await cronRoutes.fetch(
    new Request("http://localhost/pipeline-tick?dryRun=1", {
      method: "GET",
      headers: { Authorization: "Bearer valid-cron-token" },
    }),
    env
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as PipelineTickResult;
  assert.equal(json.ok, true);
  assert.equal(json.dryRun, true);
  assert.ok(typeof json.checkedAt === "string" && !Number.isNaN(Date.parse(json.checkedAt)));
  assert.equal(json.reminders.sent, 0);
  assert.equal(json.followups.emailed, 0);
});

// ─── 3. Dry-Run vs Live Execution & Per-Run Caps ──────────────────────────────

test("dryRun=1 inspects overdue invoices & stale sequences without sending emails or mutating DB", async () => {
  const fixedNow = Date.parse("2027-01-01T12:00:00Z");
  const mock = createMockDb({
    invoices: [
      { id: "inv-1", userId: "u1", leadId: "l1", amount: 497, status: "open", createdAt: "2026-12-27T00:00:00Z" },
      { id: "inv-fresh", userId: "u1", leadId: "l2", amount: 197, status: "open", createdAt: "2027-01-01T08:00:00Z" },
    ],
    leads: [
      { id: "l1", userId: "u1", companyName: "Delta Plumbing", contactName: "Sam", contactEmail: "sam@delta.example", consentObtained: true },
      { id: "l2", userId: "u1", companyName: "No Consent HVAC", contactName: "Pat", contactEmail: "pat@noconsent.example", consentObtained: false },
    ],
    leadScores: [
      { leadId: "l1", userId: "u1", overallScore: 82 },
      { leadId: "l2", userId: "u1", overallScore: 90 },
    ],
    outreachSequences: [
      { id: "seq-1", userId: "u1", leadId: "l1", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-unverified", userId: "u1", leadId: "l2", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
    ],
  });

  let emailCalls = 0;
  let aiCalls = 0;

  const routes = createCronRoutes({
    getDb: () => ({ db: mock.db }),
    sendEmailFn: async () => {
      emailCalls++;
      return true;
    },
    generateAIContentFn: async () => {
      aiCalls++;
      return "Follow up text";
    },
    now: () => fixedNow,
  });

  const res = await routes.fetch(
    new Request("http://localhost/pipeline-tick?dryRun=1", {
      method: "GET",
      headers: { Authorization: "Bearer test-secret" },
    }),
    { CRON_SECRET: "test-secret", RESEND_API_KEY: "re_test" }
  );

  assert.equal(res.status, 200);
  const body = (await res.json()) as PipelineTickResult;
  assert.equal(body.ok, true);
  assert.equal(body.dryRun, true);
  assert.equal(body.reminders.checked, 2);
  assert.equal(body.reminders.eligible, 1);
  assert.equal(body.reminders.sent, 0);
  assert.equal(body.followups.checked, 2);
  assert.equal(body.followups.eligible, 1);
  assert.equal(body.followups.advanced, 0);
  assert.equal(body.followups.skipped, 1); // unconsented lead skipped
  assert.equal(emailCalls, 0, "dryRun must never send emails");
  assert.equal(aiCalls, 0, "dryRun must never call AI providers");
  assert.equal(mock.mutations.length, 0, "dryRun must never mutate DB rows");
});

test("live tick sends reminders & follow-ups safely, respects consent/suppression, and enforces per-run caps", async () => {
  const fixedNow = Date.parse("2027-01-01T12:00:00Z");
  const mock = createMockDb({
    invoices: [
      { id: "inv-1", userId: "u1", leadId: "l1", amount: 497, status: "open", createdAt: "2026-12-27T00:00:00Z" },
      { id: "inv-2", userId: "u1", leadId: "l2", amount: 197, status: "open", createdAt: "2026-12-20T00:00:00Z" },
      { id: "inv-done", userId: "u1", leadId: "l3", amount: 197, status: "open", createdAt: "2026-12-27T00:00:00Z" },
    ],
    invoiceReminders: [
      { id: "rem-old", userId: "u1", invoiceId: "inv-done", escalationLevel: 2, status: "sent" },
    ],
    leads: [
      { id: "l1", userId: "u1", companyName: "Delta Plumbing", contactName: "Sam", contactEmail: "sam@delta.example", consentObtained: true },
      { id: "l2", userId: "u1", companyName: "Summit HVAC", contactName: "Alex", contactEmail: "alex@summit.example", consentObtained: true },
      { id: "l3", userId: "u1", companyName: "Peak Roofing", contactName: "Dana", contactEmail: "dana@peak.example", consentObtained: true },
      { id: "l4", userId: "u1", companyName: "Low Score Shop", contactName: "Kim", contactEmail: "kim@low.example", consentObtained: true },
      { id: "l5", userId: "u1", companyName: "Bounced Shop", contactName: "Lee", contactEmail: "lee@bounced.example", consentObtained: true },
    ],
    leadScores: [
      { leadId: "l1", userId: "u1", overallScore: 80 },
      { leadId: "l2", userId: "u1", overallScore: 75 },
      { leadId: "l4", userId: "u1", overallScore: 30 },
      { leadId: "l5", userId: "u1", overallScore: 88 },
    ],
    outreachSequences: [
      { id: "seq-1", userId: "u1", leadId: "l1", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-2", userId: "u1", leadId: "l2", step: 2, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-low", userId: "u1", leadId: "l4", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-bounced", userId: "u1", leadId: "l5", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
    ],
    outreachAnalytics: [
      { id: "an-1", userId: "u1", leadId: "l5", sequenceId: "seq-bounced", eventType: "bounced" },
    ],
  });

  const sentTo: string[] = [];
  const routes = createCronRoutes({
    getDb: () => ({ db: mock.db }),
    sendEmailFn: async (_env, to) => {
      sentTo.push(to);
      return true;
    },
    generateAIContentFn: async () => "Checking back in on our earlier note — would you like the 1-page summary?",
    now: () => fixedNow,
  });

  const res = await routes.fetch(
    new Request("http://localhost/pipeline-tick", {
      method: "POST",
      headers: { Authorization: "Bearer live-secret", "content-type": "application/json" },
      body: JSON.stringify({ dryRun: false }),
    }),
    {
      CRON_SECRET: "live-secret",
      RESEND_API_KEY: "re_live_key",
      CRON_MAX_REMINDERS: "1",
      CRON_MAX_FOLLOWUPS: "1",
    }
  );

  assert.equal(res.status, 200);
  const body = (await res.json()) as PipelineTickResult;
  assert.equal(body.ok, true);
  assert.equal(body.dryRun, false);

  // Cap of 1 reminder applied: inv-1 sent, inv-2 hit cap, inv-done was already handled
  assert.equal(body.reminders.sent, 1);
  assert.equal(body.reminders.capped, true);

  // Cap of 1 follow-up applied: seq-1 sent, seq-2 hit cap before seq-low/seq-bounced
  assert.equal(body.followups.advanced, 1);
  assert.equal(body.followups.emailed, 1);
  assert.equal(body.followups.capped, true);

  assert.deepEqual(sentTo, ["sam@delta.example", "sam@delta.example"]);
  // Verify seq-1 moved to step 2
  const updatedSeq = mock.store.outreachSequences.find((s) => s.id === "seq-1");
  assert.equal(updatedSeq.step, 2);
});

test("live tick skips bounced/unconsented sequences and marks low-score stale sequences dead", async () => {
  const fixedNow = Date.parse("2027-01-01T12:00:00Z");
  const mock = createMockDb({
    leads: [
      { id: "l-low", userId: "u1", companyName: "Low Score Shop", contactName: "Kim", contactEmail: "kim@low.example", consentObtained: true },
      { id: "l-bounce", userId: "u1", companyName: "Bounced Shop", contactName: "Lee", contactEmail: "lee@bounced.example", consentObtained: true },
      { id: "l-noconsent", userId: "u1", companyName: "Unverified Shop", contactName: "Mo", contactEmail: "mo@unverified.example", consentObtained: false },
    ],
    leadScores: [
      { leadId: "l-low", userId: "u1", overallScore: 30 },
      { leadId: "l-bounce", userId: "u1", overallScore: 88 },
      { leadId: "l-noconsent", userId: "u1", overallScore: 95 },
    ],
    outreachSequences: [
      { id: "seq-low", userId: "u1", leadId: "l-low", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-bounce", userId: "u1", leadId: "l-bounce", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
      { id: "seq-noconsent", userId: "u1", leadId: "l-noconsent", step: 1, status: "sent", lastSentAt: "2026-12-28T00:00:00Z" },
    ],
    outreachAnalytics: [
      { id: "an-1", userId: "u1", leadId: "l-bounce", sequenceId: "seq-bounce", eventType: "bounced" },
    ],
  });

  let emailCalls = 0;
  const routes = createCronRoutes({
    getDb: () => ({ db: mock.db }),
    sendEmailFn: async () => {
      emailCalls++;
      return true;
    },
    now: () => fixedNow,
  });

  const res = await routes.fetch(
    new Request("http://localhost/pipeline-tick", {
      method: "GET",
      headers: { Authorization: "Bearer live-secret" },
    }),
    { CRON_SECRET: "live-secret", RESEND_API_KEY: "re_live_key" }
  );

  assert.equal(res.status, 200);
  const body = (await res.json()) as PipelineTickResult;
  assert.equal(body.followups.markedDead, 1);
  assert.equal(body.followups.skipped, 2);
  assert.equal(body.followups.emailed, 0);
  assert.equal(emailCalls, 0);
  assert.equal(mock.store.outreachSequences.find((s) => s.id === "seq-low").status, "dead");
});
