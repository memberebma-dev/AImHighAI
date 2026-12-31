# AImHighAI security SOP

Plain-language runbook. Owner: Aamber (`amber@aimhighai.io`). Review every 3 months.

## Daily / weekly habits
- **Never paste keys into chat, docs, screenshots or code.** Keys live only in Vercel → Settings → Environment Variables, marked Sensitive.
- Weekly: open https://www.aimhighai.io/api/health. Every line should say `ok: true`.
- Weekly: Supabase → Advisors (Security + Performance). Fix anything red.
- Turn on 2-step login (authenticator app, not SMS) for: GitHub, Vercel, Supabase, Stripe, Resend, Google, Cloudflare, Treg, OpenAI, Groq.

## What's already in place
- HTTPS + HSTS, clickjacking and sniffing blocked (`vercel.json` headers) on `www.aimhighai.io`.
- Business email: `amber@aimhighai.io` is the official business inbox for customer support, legal notices, and security disclosures.
- Row-level security on every table; `optins` has no public policy (server-only).
- Keys trimmed and read server-side only; `/api/health` never returns secret values.
- Public opt-in form (`/api/optin`): in-app sliding-window IP rate limiter (default 10 requests / 60s per IP via `x-forwarded-for` / `x-real-ip`, returning HTTP `429` with `Retry-After`), honeypot, strict validation, and 8 KB size cap to protect metered Treg Google Maps credits.
- Affiliate commission tracking (`POST /api/affiliates/track`): locked behind platform-owner authentication (`requireOwner`); real payment conversions are credited server-side in `backend/stripe.ts` via `trackAffiliateConversion`.
- Email webhook verification (`/api/webhooks/email/resend` and `/api/webhooks/email/sendgrid`): Resend verifies Svix HMAC-SHA256 signatures (`svix-id`, `svix-timestamp`, `svix-signature`) with a 5-minute replay tolerance using `RESEND_WEBHOOK_SECRET`; SendGrid verifies ECDSA/HMAC signatures (`x-twilio-email-event-webhook-signature`) or Bearer secret using `SENDGRID_WEBHOOK_SECRET`. Both fail closed with HTTP `503` in production if unconfigured and return `401` on invalid signatures.
- Consistent tier gating enforced on both backend (`/api/analytics`, `/api/orchestrator`, `/api/smart-followup`) and frontend (Sidebar including Audits, Leads actions, Outreach).
- `/.well-known/security.txt` and `/security` for vulnerability reports.

## If you think you've been hacked (incident steps)
1. **Contain (first 15 min):** roll the key that might be exposed. Stripe: Developers → API keys → Roll. Supabase: Settings → API → rotate service role. Then update it in Vercel and click Redeploy.
2. **Check money:** Stripe → Payments and Payouts for anything you don't recognise. Change the payout bank only from inside Stripe.
3. **Check access:** GitHub → Settings → Sessions / Collaborators; Vercel → Team members; Supabase → Team. Remove anyone you don't know.
4. **Roll back the site if it's defaced:** Vercel → Deployments → pick the last good one → "Promote to Production". (Every deploy is kept, so this is instant and reversible.)
5. **Look at logs:** Vercel → Logs (filter 4xx/5xx); Supabase → Logs → Auth.
6. **Tell people if personal data leaked.** Most US states require notice to affected people "without unreasonable delay". Talk to a lawyer before sending.
7. **Write it down:** date, what happened, what you changed. Keep it in this folder as `incident-YYYY-MM-DD.md`.

## Keys that have been exposed and must be rolled
- **Nov 2026 chat exposure:** The keys pasted into chat on Nov 2026 (Stripe live secret + restricted, OpenAI, Groq, SendGrid, Resend, Treg) should all be rolled once, then updated in Vercel.
- **Dec 31 Grok public share link exposure:** Revoke/delete the Dec 31 Grok public share link and rotate any secrets, API keys, webhook signing secrets, or private credentials referenced in that shared thread, then update Vercel Environment Variables and redeploy `www.aimhighai.io`.

## Still to do
- Add Vercel Firewall edge rate limit on `/api/optin` as defense-in-depth alongside the in-app rate limiter (Vercel → Firewall → Add rule: path `/api/optin`, 10 requests / minute / IP).
- Configure `RESEND_WEBHOOK_SECRET` and `SENDGRID_WEBHOOK_SECRET` in Vercel production environment variables (endpoints fail closed with `503` until set).
- Verify SPF/DKIM/DMARC records for `amber@aimhighai.io` on `www.aimhighai.io` and confirm all legal/public pages reference `amber@aimhighai.io` instead of any personal address.
- Have a lawyer review the Privacy Policy and Terms before heavy paid traffic.
