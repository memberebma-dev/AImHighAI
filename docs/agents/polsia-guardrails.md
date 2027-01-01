# Polsia AI Safety Guardrails & 14-Day ROI Scorecard (AImHighAI.io)

Plain-English checklist if you test **Polsia AI** for sales or marketing experiments for **www.aimhighai.io** (`amber@aimhighai.io`).

Treat Polsia strictly as a **sandboxed marketing and copy-testing lab**—never as an owner of your revenue, code, or primary email domain.

---

## 1. The 3 Hard Red Lines (DO NOT Cross These)

1. **DO NOT connect your live AImHighAI Stripe account**
   - **Why:** Connecting live Stripe exposes your 100% revenue margin to platform revenue cuts/fees, risks unapproved price or subscription changes, and breaks AImHighAI's server-verified 4-plan Offer Ladder (`backend/lib/offers.ts`).
   - **Rule:** All checkouts, invoices, and subscriptions stay 100% inside `www.aimhighai.io` -> your own Stripe account.

2. **DO NOT give Polsia GitHub push/write access to `memberebma-dev/AImHighAI`**
   - **Why:** Autonomous edits to your production repo can break `/api/optin` rate limits, webhook signature checks, canonical domain redirects, or security headers in `vercel.json`.
   - **Rule:** Antigravity + your direct review remain the sole path to code changes and Vercel deploys.

3. **DO NOT let Polsia cold-email prospects from `amber@aimhighai.io` (or any `@aimhighai.io` address)**
   - **Why:** One aggressive cold-email blast damages SPF/DKIM/DMARC sender reputation for your primary domain—which can push real Stripe invoices, Lead Leak Audit emails, and customer support replies into Spam.
   - **Rule:** If you test cold outbound inside Polsia, buy and warm up a separate secondary burner domain (example: `aimhighmail.co` or `tryaimhighlocal.com`) with its own DNS and inbox, completely isolated from `aimhighai.io`.

---

## 2. What Polsia CAN Safely Do (Sandboxed Lab Scope)

Use Polsia strictly to test top-of-funnel messaging, ad creative angles, and outreach copy—sending **100% of clicks** to your existing UTM-tracked landing pages on `www.aimhighai.io`:

| Experiment Type | Exact Safe Destination URL |
| :--- | :--- |
| General local business audit test | `https://www.aimhighai.io/free-audit?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=audit_test_01` |
| Plumber missed-call angle | `https://www.aimhighai.io/plumbers?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=plumbers_test_01` |
| HVAC emergency-call angle | `https://www.aimhighai.io/hvac?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=hvac_test_01` |
| Roofer storm-review angle | `https://www.aimhighai.io/roofers?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=roofers_test_01` |
| Missed-call ROI calculator angle | `https://www.aimhighai.io/missed-call-calculator?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=calc_test_01` |

**Why this works cleanly:** `public/assets/optin.js` automatically captures `utm_source=polsia` into Supabase (`optins.utm`) and includes it in every new-lead email sent to you. You can see exact lead counts and conversions with zero Polsia access to Stripe, Supabase, or GitHub.

---

## 3. Pre-Flight Checklist (Complete Before Turning Polsia On)

- [ ] **Stripe disconnected:** Confirmed zero Stripe API keys or Stripe OAuth connected to Polsia.
- [ ] **GitHub disconnected:** Confirmed zero GitHub write/push permissions on `memberebma-dev/AImHighAI`.
- [ ] **Primary email protected:** Confirmed `amber@aimhighai.io` and Resend/SendGrid production keys are NOT connected to Polsia.
- [ ] **Hard spend cap set:** Set a strict monthly/trial card limit (or virtual single-use card with a low cap) so Polsia cannot auto-bill uncapped ad or AI usage.
- [ ] **Brand prompt pasted:** Give Polsia the exact 4-plan Offer Ladder (`$497+$49/mo` Website build + care, `$197/mo` Review growth, `$197/mo` Missed-call text-back, `$497/mo` Local SEO), consequence-first voice rules, zero hype words, and the canonical `utm_source=polsia` URLs above.

---

## 4. 14-Day ROI Scorecard (Keep vs. Cancel)

Fill in these numbers on **Day 7** and **Day 14** using your Supabase `optins` table (filtered by `utm->>'utm_source' = 'polsia'`) and Stripe paid invoices:

| Metric | Target (Keep Threshold) | Day 7 Actual | Day 14 Actual |
| :--- | :--- | :---: | :---: |
| **Total Polsia Cost (subscription + ads/usage)** | Track exact `$` spent | `$___` | `$___` |
| **Qualified `/free-audit` or Niche Opt-ins (`utm_source=polsia`)** | `>= 10` qualified trade leads | `___` | `___` |
| **Cost per Qualified Audit Lead** | `< $15` per lead | `$___` | `$___` |
| **Paid Plan Conversions (`$197/mo`–`$497/mo`)** | `>= 1` paying customer | `___` | `___` |
| **Founder Cleanup Time (fixing off-brand copy / spam)** | `< 2 hours/week` | `___ hrs` | `___ hrs` |
| **Brand, Spam, or Pricing Violations** | `0` incidents | `___` | `___` |

### Hard Day-14 Decision Rule

- **KEEP (and keep sandboxed):**
  - Generated **>= 1 paid AImHighAI customer** (`$197/mo`–`$497/mo`), **OR** generated **>= 10 qualified trade audit leads** at `< $15/lead`, **AND** had **0** brand/spam/pricing incidents.
- **CANCEL ON DAY 14:**
  - **0 paid customers AND fewer than 5 qualified leads** after 14 days, **OR**
  - Cost per lead exceeded `$25`, **OR**
  - Any spam complaint, hallucinated price/guarantee, or more than 2 hours/week spent cleaning up Polsia's output (Hermes + Grok + OpenClaw already cover that lane at ~$2–$3/day with full control).

---

## 5. Clean Exit Checklist (If You Cancel on Day 14)

1. Export any top-performing ad hooks or subject lines from Polsia and add the best 2–3 lines to Hermes's `winning_patterns` in `memory/aimhighai_growth_state.json`.
2. Pause all active campaigns and cancel the Polsia subscription (confirm cancellation email).
3. Revoke any temporary API keys, burner inbox passwords, or social connections granted to Polsia.
4. Keep your `utm_source=polsia` historical rows in Supabase as baseline benchmark data for future experiments.
