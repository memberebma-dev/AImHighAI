import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml,
  buildOutreachEmail,
  getFromAddress,
  getSiteUrl,
  sendEmail,
  SITE_URL,
} from "./email.js";
import {
  DEFAULT_PUBLIC_APP_URL,
  PUBLIC_APP_URL,
  BACKEND_URL,
  getPublicAppUrl,
  getBackendUrl,
} from "./config.js";

test("escapeHtml escapes HTML special characters and handles nullish inputs", () => {
  assert.equal(
    escapeHtml(`<script>alert("xss" & '1')</script>`),
    "&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;"
  );
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
});

test("buildOutreachEmail escapes contactName, companyName, and emailBody while preserving newlines via <br/>", () => {
  const html = buildOutreachEmail(
    `Jane <img src=x onerror=alert(1)>`,
    `Acme & "Co" <script>evil()</script>`,
    "Line 1 <b>bold</b>\nLine 2 & more\n\nSecond paragraph 'quoted'",
    { PUBLIC_APP_URL: "https://custom.aimhighai.io/" }
  );

  assert.ok(!html.includes("<script>"), "must not contain unescaped <script>");
  assert.ok(!html.includes("<img "), "must not contain unescaped <img>");
  assert.ok(!html.includes("<b>bold</b>"), "must not contain unescaped <b>");
  assert.ok(html.includes("Hi Jane &lt;img src=x onerror=alert(1)&gt;,"));
  assert.ok(html.includes("Prepared for Acme &amp; &quot;Co&quot; &lt;script&gt;evil()&lt;/script&gt;"));
  assert.ok(html.includes("<p>Line 1 &lt;b&gt;bold&lt;/b&gt;<br/>Line 2 &amp; more</p>"));
  assert.ok(html.includes("<p>Second paragraph &#39;quoted&#39;</p>"));
  assert.ok(html.includes(`href="https://custom.aimhighai.io"`));
  assert.ok(html.includes(">custom.aimhighai.io</a>"));
});

test("dynamic config falls back cleanly to https://www.aimhighai.io when env vars are absent", () => {
  const prevPublic = process.env.PUBLIC_APP_URL;
  const prevVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.PUBLIC_APP_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

  try {
    assert.equal(getPublicAppUrl({}), DEFAULT_PUBLIC_APP_URL);
    assert.equal(getPublicAppUrl({}), "https://www.aimhighai.io");
    assert.equal(getBackendUrl({}), "https://www.aimhighai.io/api");
    assert.equal(getSiteUrl({}), "https://www.aimhighai.io");
    assert.equal(
      getPublicAppUrl({ VERCEL_PROJECT_PRODUCTION_URL: "preview.aimhighai.io/" }),
      "https://preview.aimhighai.io"
    );
    assert.equal(
      getPublicAppUrl({
        PUBLIC_APP_URL: "https://app.aimhighai.io/",
        VERCEL_PROJECT_PRODUCTION_URL: "preview.aimhighai.io",
      }),
      "https://app.aimhighai.io"
    );
    assert.ok(typeof PUBLIC_APP_URL === "string" && PUBLIC_APP_URL.startsWith("https://"));
    assert.ok(typeof BACKEND_URL === "string" && BACKEND_URL.endsWith("/api"));
    assert.ok(typeof SITE_URL === "string" && SITE_URL.startsWith("https://"));
  } finally {
    if (prevPublic !== undefined) process.env.PUBLIC_APP_URL = prevPublic;
    if (prevVercel !== undefined) process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercel;
  }
});

test("getFromAddress and sendEmail resolve sender dynamically per call with amber@aimhighai.io default", async () => {
  const prevFrom = process.env.EMAIL_FROM_ADDRESS;
  delete process.env.EMAIL_FROM_ADDRESS;

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: any }> = [];

  try {
    assert.equal(getFromAddress({}), "amber@aimhighai.io");
    assert.equal(getFromAddress({ EMAIL_FROM_ADDRESS: "sales@aimhighai.io" }), "sales@aimhighai.io");

    globalThis.fetch = (async (url: any, init: any) => {
      requests.push({ url: String(url), body: JSON.parse(String(init?.body || "{}")) });
      return new Response(null, { status: 202 });
    }) as typeof fetch;

    const ok1 = await sendEmail(
      { SENDGRID_API_KEY: "sg_test" },
      "lead@example.com",
      "Hello",
      "<p>Hi</p>"
    );
    assert.equal(ok1, true);
    assert.equal(requests[0].body.from.email, "amber@aimhighai.io");

    const ok2 = await sendEmail(
      { SENDGRID_API_KEY: "sg_test", EMAIL_FROM_ADDRESS: "custom@aimhighai.io" },
      "lead@example.com",
      "Hello",
      "<p>Hi</p>"
    );
    assert.equal(ok2, true);
    assert.equal(requests[1].body.from.email, "custom@aimhighai.io");

    // Verify Resend fallback when default sender gets 403 unverified-domain response
    const resendCalls: any[] = [];
    globalThis.fetch = (async (_url: any, init: any) => {
      const parsed = JSON.parse(String(init?.body || "{}"));
      resendCalls.push(parsed);
      if (resendCalls.length === 1) return new Response("domain not verified", { status: 403 });
      return new Response(JSON.stringify({ id: "re_1" }), { status: 200 });
    }) as typeof fetch;

    const ok3 = await sendEmail(
      { RESEND_API_KEY: "re_test" },
      "lead@example.com",
      "Hello",
      "<p>Hi</p>"
    );
    assert.equal(ok3, true);
    assert.equal(resendCalls.length, 2);
    assert.equal(resendCalls[0].from, "AImHighAI <amber@aimhighai.io>");
    assert.equal(resendCalls[1].from, "AImHighAI <onboarding@resend.dev>");
  } finally {
    globalThis.fetch = originalFetch;
    if (prevFrom !== undefined) process.env.EMAIL_FROM_ADDRESS = prevFrom;
  }
});
