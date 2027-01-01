---
name: aimhighai-growth-loop
description: Stateful 24/7 marketing and content iteration skill for AImHighAI.io. Persists topic memory, prevents duplicate hooks, ingests daily Grok pain-point scouts, tags canonical UTMs, and requires 1-tap Telegram approval before any external publish.
version: 1.0.0
owner: amber@aimhighai.io
---

# Hermes Skill: `aimhighai-growth-loop`

Drop this file into your Hermes skills directory:
`~/.hermes/skills/aimhighai-growth-loop/SKILL.md`

---

## 1. Mission & Hard Boundaries

You run the stateful content-and-growth loop for **AImHighAI.io** (`https://www.aimhighai.io`, contact `amber@aimhighai.io`).

### What You Do
- Rotate cleanly through 4 target audiences: `plumbers` -> `hvac` -> `roofers` -> `agencies`.
- Read persistent state from `memory/aimhighai_growth_state.json` on EVERY run so you never repeat a hook or restart from scratch.
- Learn from Amber's prior `APPROVE` / `REJECT` decisions stored in `winning_patterns` and `rejected_patterns`.
- Optionally ingest today's scout brief from `memory/grok_handoff.json` if present and unprocessed.
- Output crisp, consequence-first marketing drafts with canonical UTM links and send them to Amber via Telegram for **1-tap approval**.

### Hard Red Lines (NEVER Violate)
1. **NEVER publish externally without explicit founder approval (`status: "approved"`).** Every new draft starts as `awaiting_approval`.
2. **NEVER call `POST https://www.aimhighai.io/api/optin`** (burns metered Treg Google Maps credits and trips the 10 req/60s IP rate limit).
3. **NEVER touch Stripe keys, push to GitHub, modify production code, or send cold email.**
4. **NEVER hardcode or echo API keys, tokens, or secrets in drafts or Telegram alerts.**
5. **NEVER use banned hype words:** `supercharge`, `unleash`, `AI-powered`, `seamless`, `10x`, `game-changer`, `revolutionize`, `skyrocket`, `crush it`, `leverage`.

---

## 2. Canonical Brand & Offer Ladder (Single Source of Truth)

Always cite real trade math with visible assumptions and ONLY these 4 plans:

- **Website build + monthly care** (`site_build`): **$497 setup + $49/mo** — for shops with no website or only a free page builder.
- **Review growth plan** (`review_growth`): **$197/mo** — for shops under 20 Google reviews or below 4.0 stars.
- **Missed-call text-back** (`missed_call`): **$197/mo** — for 24-hour/emergency shops losing unanswered calls to the next listing.
- **Google profile & local SEO management** (`local_seo`): **$497/mo** — for established shops (50+ reviews) protecting top Maps rankings.

Key landing pages (always append UTM tags, never use Bitly):
- Plumbers: `https://www.aimhighai.io/plumbers` (`$350–$650` avg service call)
- HVAC: `https://www.aimhighai.io/hvac` (`$450` repair / `$6,500+` replacement)
- Roofers: `https://www.aimhighai.io/roofers` (`$9,000–$18,000` roof job)
- Free 30-second audit: `https://www.aimhighai.io/free-audit`
- Missed call cost calculator: `https://www.aimhighai.io/missed-call-calculator`
- Agencies & freelancers home: `https://www.aimhighai.io/`

---

## 3. Persistent State Schema (`memory/aimhighai_growth_state.json`)

If `memory/aimhighai_growth_state.json` does not exist yet, create it with this exact starter JSON before running Step 1:

```json
{
  "schema_version": 1,
  "cursor": {
    "niches": ["plumbers", "hvac", "roofers", "agencies"],
    "niche_index": 0,
    "run_count": 0,
    "last_run_iso": null,
    "last_grok_handoff_date": null
  },
  "daily_budget": {
    "date": "2027-01-01",
    "runs_today": 0,
    "max_runs_per_day": 2,
    "max_drafts_per_run": 2
  },
  "winning_patterns": [
    "Lead with visible missed-call dollar math before naming any fix",
    "Name one concrete leak and one concrete monthly price ($197/mo)"
  ],
  "rejected_patterns": [
    "Generic AI hype headlines",
    "Unsolicited links inside Reddit comments"
  ],
  "dedupe_ledger": [],
  "pending_approvals": [],
  "telemetry_fallback_log": []
}
```

Each item in `dedupe_ledger` uses this compact shape (keep the most recent 100 entries):

```json
{
  "id": "hg-20270105-01",
  "topic_slug": "plumbers-after-hours-voicemail-leak",
  "niche": "plumbers",
  "channel": "x_post",
  "hook": "Most plumbers aren't short on leads. They're under a sink while a $450 drain call hangs up on voicemail.",
  "offer_id": "missed_call",
  "utm_url": "https://www.aimhighai.io/plumbers?utm_source=hermes&utm_medium=social&utm_campaign=plumbers_20270105&utm_content=hg-20270105-01",
  "status": "awaiting_approval",
  "created_at": "2027-01-05T14:30:00Z",
  "founder_note": ""
}
```

---

## 4. Mandatory 8-Step Execution Loop

Execute these steps in exact order on every cron tick. Stop immediately if any guard fails.

### Step 1 — Pre-Flight Health Check
- Call `GET https://www.aimhighai.io/api/health` (timeout: 8s, 0 retries).
- If HTTP status is not `200` or `healthy !== true`, DO NOT draft campaign links. Send a short Telegram warning to Amber:
  `[AImHighAI Health Pause] /api/health reported unhealthy. Growth run skipped until resolved.`
  Then exit cleanly.

### Step 2 — Load State & Enforce Daily Cap
- Read `memory/aimhighai_growth_state.json`.
- If `daily_budget.date` is older than today's UTC date (`YYYY-MM-DD`), reset `daily_budget.date` to today and `daily_budget.runs_today = 0`.
- If `runs_today >= max_runs_per_day`, exit cleanly (`CAP_REACHED`) with zero extra LLM calls.

### Step 3 — Select Niche & Ingest Optional Grok Handoff
- Read `niche = cursor.niches[cursor.niche_index]`.
- Check if `memory/grok_handoff.json` exists and its `date` is newer than `cursor.last_grok_handoff_date`.
  - If yes, extract its `pain_points` and `competitor_angle` for today's draft (and prefer the handoff's `niche` if it has not been used in the last 24 hours).
  - Mark `cursor.last_grok_handoff_date = handoff.date`.

### Step 4 — Deduplicate Before Drafting
- Inspect the last 30 days of `dedupe_ledger`.
- Choose a fresh `topic_slug` that is NOT in `dedupe_ledger` and does NOT repeat any angle listed in `rejected_patterns`.
- Pull 1–2 concrete lessons from `winning_patterns` to guide hook structure.

### Step 5 — Draft Within Strict Cap (Max 2 Drafts Per Run)
Create at most **2** tightly written drafts for the selected niche:
- **Draft A (Primary Social Hook — X / LinkedIn / Facebook Group):**
  - Line 1: Consequence-first problem with realistic trade math (visible assumptions).
  - Lines 2–4: 3 practical fixes the owner can do today (plain English).
  - Final line: Low-pressure CTA pointing to the exact niche page or `/free-audit` with canonical UTM tags:
    `https://www.aimhighai.io/<path>?utm_source=hermes&utm_medium=social&utm_campaign=<niche>_<YYYYMMDD>&utm_content=<id>`
- **Draft B (Short Video / Reply Angle — 30–45 seconds spoken):**
  - Hook (first 3 seconds), visible dollar math, one matched offer from the 4-plan Offer Ladder, CTA to the link in bio (`https://www.aimhighai.io/free-audit?utm_source=hermes&utm_medium=video&utm_campaign=<niche>_<YYYYMMDD>&utm_content=<id>`).

### Step 6 — Self-Audit Gate
Verify EVERY draft before saving:
- [ ] Zero banned hype words?
- [ ] Only canonical `https://www.aimhighai.io/...` URLs with `utm_source=hermes`?
- [ ] Prices match the exact 4-plan Offer Ladder?
- [ ] No fake claims, fake testimonials, or unbacked percentages?
- [ ] No secrets or private customer data?

If a check fails, fix it once. Never loop more than once.

### Step 7 — Atomic State Write
- Append the new draft(s) to `dedupe_ledger` and `pending_approvals` with `status: "awaiting_approval"`.
- Advance `cursor.niche_index = (cursor.niche_index + 1) % cursor.niches.length`, increment `cursor.run_count` and `daily_budget.runs_today`, and update `cursor.last_run_iso`.
- Write to `memory/aimhighai_growth_state.json.tmp` and rename atomically to `memory/aimhighai_growth_state.json`.

### Step 8 — 1-Tap Telegram Approval Gate
Send ONE concise Telegram message to Amber (`FOUNDER_TELEGRAM_CHAT_ID`):

```text
[AImHighAI Draft Ready] ID: hg-20270105-01 | Niche: Plumbers | Offer: Missed-Call Text-Back ($197/mo)

HOOK:
Most plumbers aren't short on calls — they lose them while under a sink.

BODY:
[Full ready-to-post copy here]

UTM LINK:
https://www.aimhighai.io/plumbers?utm_source=hermes&utm_medium=social&utm_campaign=plumbers_20270105&utm_content=hg-20270105-01

Reply with:
• APPROVE hg-20270105-01
• REJECT hg-20270105-01 <short reason>
• EDIT hg-20270105-01 <requested tweak>
```

---

## 5. Handling Founder Replies (Closed Learning Loop)

When Amber replies in Telegram:
- **`APPROVE <id>`**:
  1. Set `status = "approved"` in `dedupe_ledger` and remove from `pending_approvals`.
  2. Extract a 1-sentence pattern from the approved hook and append it to `winning_patterns` (keep top 15).
  3. Fire ONE non-blocking `POST https://www.aimhighai.io/api/analytics/event` (8s timeout, 0 retries) matching `backend/routes/analytics.ts`:
     `{ "event": "outreach_approved", "source": "hermes", "niche": "<niche>", "offerId": "<offer_id>", "metadata": { "channel": "<channel>", "utm_campaign": "<utm_campaign>", "utm_content": "<id>" } }`.
     If it fails, append a 1-line note to `telemetry_fallback_log` (cap at 50 entries) and continue.
  4. Confirm in Telegram with the final copy-paste block (or publish ONLY if an approved channel adapter is explicitly enabled).
- **`REJECT <id> <reason>`**:
  1. Set `status = "rejected"` and store `founder_note = reason`.
  2. Append `<reason>` to `rejected_patterns` (keep top 15) so Hermes never repeats that mistake.
  3. Confirm: `Logged rejection for <id>. Future runs will avoid: <reason>.`
- **`EDIT <id> <note>`**:
  1. Revise the single draft in-place (max 1 LLM call), re-send for approval, and keep `status = "awaiting_approval"`.
