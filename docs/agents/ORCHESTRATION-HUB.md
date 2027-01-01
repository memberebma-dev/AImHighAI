# AImHighAI Multi-Agent Marketing Orchestration Hub

Plain-English operating manual for running **Antigravity**, **Hermes Agent**, **OpenClaw**, **Grok**, and optional **Polsia AI** together for **www.aimhighai.io** (`amber@aimhighai.io`) without duplicate work, runaway API bills, or anyone touching your code or Stripe account.

---

## 1. System Architecture (One Owner Per Lane)

```mermaid
flowchart TD
    Grok["Grok Scheduled Task (Daily 07:30)\nX/Social Pain-Point & Competitor Scout"]
    Hermes["Hermes Agent (24/7 Skill-Loop)\nState Memory + Hook Iteration + Telegram Gate"]
    OpenClaw["OpenClaw (Budget-Capped Executor)\nPinterest, Quora, Reddit & YouTube Drafts"]
    Polsia["Polsia AI (Optional Sandboxed Lab)\nCopy & Ad Tests Only — No Stripe/GitHub/Primary Email"]
    Antigravity["Antigravity (Lead CTO & Engineering)\nCode, Security, Vercel Deploys, Stripe & Cron Engine"]

    Telegram["Founder 1-Tap Approval\nTelegram / amber@aimhighai.io"]
    Site["www.aimhighai.io Funnel\n/free-audit, /plumbers, /hvac, /roofers, /missed-call-calculator"]
    Telemetry["Safe API Telemetry\nGET /api/health & POST /api/analytics/event"]
    Revenue["AImHighAI Backend & Stripe\noptins.utm -> Offer Ladder Checkout -> Billing Portal"]

    Grok -->|"Daily JSON/MD handoff"| Hermes
    Hermes -->|"1-tap draft approval"| Telegram
    OpenClaw -->|"Budget-capped channel drafts"| Telegram
    Telegram -->|"Approved posts + UTM links"| Site
    Polsia -->|"Sandboxed UTM traffic only"| Site

    Hermes -.->|"Health check + touchpoint log"| Telemetry
    OpenClaw -.->|"Health check + touchpoint log"| Telemetry

    Site -->|"Automatic UTM capture (optin.js)"| Revenue
    Antigravity -->|"Deploys & Vercel Cron (/api/cron/pipeline-tick)"| Site
    Antigravity -->|"Owns code, DB & Stripe"| Revenue
```

### Strict Ownership Boundaries

| Agent / Tool | What It Owns | Strictly Forbidden From Touching |
| :--- | :--- | :--- |
| **Antigravity** | All code in `memberebma-dev/AImHighAI`, Vercel deploys, Supabase migrations, Stripe Checkout/Billing Portal, Vercel Cron (`/api/cron/pipeline-tick`), security fixes | N/A (engineering lead) |
| **Grok** | Daily live X/social pain-point discovery and competitor research for plumbers, HVAC, roofers, and local agencies | Never paste API keys/secrets; never publish public share links; never touch code or Stripe |
| **Hermes Agent** | Persistent marketing memory (`memory/aimhighai_growth_state.json`), turning Grok signals into sharpened hooks, deduplicating topics, sending 1-tap Telegram drafts | Never pushes to GitHub; never calls `/api/optin`; never holds Stripe keys or sends cold email |
| **OpenClaw** | Low-cost, step-by-step channel drafts (Pinterest pins, Quora answers, Reddit drafts, YouTube scripts) under hard token/spend ceilings | Never runs uncapped loops; never posts links in YouTube comments; never touches Stripe or GitHub write |
| **Polsia AI (Optional)** | Sandboxed marketing copy/ad experiments pointing UTM traffic to `www.aimhighai.io` | **NEVER** connect live Stripe; **NEVER** give GitHub push access; **NEVER** send cold email from `@aimhighai.io` |

---

## 2. Why Recurring Agents Stall (The 5 Exact Root Causes)

If Hermes, OpenClaw, or Grok stopped iterating cleanly on a recurring schedule, one or more of these 5 failure modes caused it:

1. **No persistent `state.json` cursor**
   Every scheduled run starts with a blank context window. Without reading a cursor file on disk (`niche_index`, `channel_step`, `last_run_iso`), the agent forgets what it did yesterday and restarts Step 1 forever.
2. **No deduplication ledger**
   Without saving a hash or slug of every topic/hook it already drafted or got rejected on, the agent repeats the same "plumbers miss calls" angle five days in a row—causing audience fatigue and platform spam bans.
3. **Runaway context & token loops**
   Agents that scrape huge pages into chat history, retry failing tool calls endlessly, or use an expensive frontier model for basic formatting either blow through daily API budgets (OpenClaw's classic failure mode) or crash mid-turn on tool limits (Grok's classic failure mode).
4. **Broken auth & environment drift between cron runs**
   Environment variables exported in an interactive terminal (`export KEY=...`) disappear when a cron job or daemon spawns a non-interactive subshell. The run hits HTTP `401` and either dies silently or enters a retry storm.
5. **No feedback loop back to real conversion data**
   If an agent never learns which hooks Amber approved, which ones she rejected, or which `utm_source` / `utm_campaign` links actually produced `/free-audit` opt-ins, it can only generate random variations instead of improving.

---

## 3. The Universal Stateful Iteration Protocol

Every recurring marketing agent (Hermes and OpenClaw on disk; Grok via day-of-week rotation) follows this exact 6-step contract on every single tick:

1. **`READ STATE`** — Load the local JSON state file (`cursor`, `dedupe_ledger`, `daily_budget`, `winning_patterns`, `rejected_patterns`). If the daily spend/run cap is already hit, exit cleanly with status `CAP_REACHED`.
2. **`DEDUPE`** — Compare candidate niche, topic, and hook against the last 30 days of `published`, `awaiting_approval`, and `rejected` entries. Skip any match immediately.
3. **`ACT WITHIN CAP`** — Execute **one** bounded unit of work inside strict `maxIterations`, tool-call, and runtime caps. Never loop indefinitely on a failed tool call.
4. **`TAG UTM`** — Attach a canonical `https://www.aimhighai.io/...` URL with exact `utm_source`, `utm_medium`, `utm_campaign`, and `utm_content` tags. Never use Bitly or link shorteners.
5. **`WRITE STATE`** — Atomically save the updated state file (`cursor` advanced, new draft recorded, spend/token tally updated) and emit an optional non-blocking touchpoint log.
6. **`APPROVAL GATE`** — Send the finished draft packet to Telegram (or `amber@aimhighai.io`) for 1-tap approval before external publishing. Record `APPROVE` / `REJECT` feedback back into `winning_patterns` / `rejected_patterns` so the next tick improves.

---

## 4. Canonical UTM Convention Table

`public/assets/optin.js` automatically reads `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `ref`, and `plan` from the visitor's URL and stores them in Supabase (`optins.utm`) AND prints them in your new-lead email alert. Every agent MUST use these exact canonical URLs:

| Agent (`utm_source`) | Allowed `utm_medium` Values | `utm_campaign` Format | Canonical Destination URLs |
| :--- | :--- | :--- | :--- |
| **`hermes`** | `social`, `guide`, `newsletter`, `dm_reply` | `<niche>_<YYYYMMDD>` (e.g., `plumbers_20270105`) | `https://www.aimhighai.io/free-audit?utm_source=hermes&utm_medium=social&utm_campaign=plumbers_20270105&utm_content=hook_a` |
| **`openclaw`** | `pinterest`, `quora`, `reddit`, `youtube_bio` | `<channel>_<niche>_<YYYYMMDD>` | `https://www.aimhighai.io/missed-call-calculator?utm_source=openclaw&utm_medium=pinterest&utm_campaign=pinterest_plumbers_20270105` |
| **`grok`** | `x_post`, `x_reply`, `scout_brief` | `daily_scout_<niche>_<YYYYMMDD>` | `https://www.aimhighai.io/hvac?utm_source=grok&utm_medium=x_post&utm_campaign=daily_scout_hvac_20270105` |
| **`polsia`** | `sandbox_ad`, `sandbox_copy`, `sandbox_outbound` | `test_<experiment>_<YYYYMMDD>` | `https://www.aimhighai.io/roofers?utm_source=polsia&utm_medium=sandbox_copy&utm_campaign=test_storm_reviews_20270105` |

### Approved Target Pages on `www.aimhighai.io`

| Page URL | Best Audience & Hook |
| :--- | :--- |
| `https://www.aimhighai.io/free-audit` | Any local service owner wanting a free 30-second Google Maps, website, and review leak check |
| `https://www.aimhighai.io/plumbers` | Plumbers losing `$350–$650` emergency drain/leak calls while under a sink |
| `https://www.aimhighai.io/hvac` | HVAC shops losing `$450` repairs and `$6,500+` replacements during peak no-cool/no-heat surges |
| `https://www.aimhighai.io/roofers` | Roofers losing `$9,000–$18,000` storm inspections because competitors show more recent Google reviews |
| `https://www.aimhighai.io/missed-call-calculator` | Any trade owner who wants to plug in weekly missed calls and see their monthly dollar loss |
| `https://www.aimhighai.io/guides/plumbers-missed-calls` | Educational guide for Pinterest, Quora, and organic search readers |
| `https://www.aimhighai.io/` | Solo agencies & freelancers who want to find local businesses with visible leaks, match one offer, and bill via Stripe |

---

## 5. Safe API Endpoints Policy

### Allowed Endpoints

1. **`GET https://www.aimhighai.io/api/health`** (Public, free — zero metered calls)
   - Call once at the start of a Hermes or OpenClaw run.
   - Expected response: HTTP `200` with `{ "healthy": true, "checks": { ... } }`.
   - Rule: If `healthy !== true` or HTTP `503`, pause campaign publishing for that tick and alert Amber on Telegram.

2. **`POST https://www.aimhighai.io/api/analytics/event`** (Public, rate-limited funnel telemetry — 60 req/60s, 4 KB max)
   - Used by Hermes and OpenClaw to record **founder-approved** campaign touchpoints using the server's allowlisted `outreach_approved` event (other allowlisted funnel events like `landing_viewed`, `audit_completed`, `checkout_started`, and `paid_conversion` are emitted by the site/backend).
   - Exact accepted payload format (matching `backend/routes/analytics.ts`):
     ```json
     {
       "event": "outreach_approved",
       "source": "hermes",
       "niche": "plumbers",
       "offerId": "missed_call",
       "metadata": {
         "channel": "x_post",
         "utm_campaign": "plumbers_20270105",
         "utm_content": "hg-20270105-01",
         "target_url": "https://www.aimhighai.io/plumbers"
       }
     }
     ```
   - **Fail-safe rule:** Keep `metadata` flat (up to 12 string/number/boolean keys, max 200 chars each), send with an 8-second timeout and **zero retries**. Only fire when Amber approves a draft (never on unapproved drafts or in loops). If the request fails, log locally to `state.json` and finish cleanly.

### Strictly Forbidden Endpoints & Credentials

| Forbidden Target | Why It Is Blocked |
| :--- | :--- |
| **`POST /api/optin`** | Consumes metered **Treg Google Maps credits**, sends real emails via Resend, and is protected by a strict IP rate limiter (`10 requests / 60s` -> HTTP `429`). Marketing agents must NEVER call `/api/optin` in cron loops or synthetic tests. |
| **`/api/stripe/*` & `STRIPE_SECRET_KEY`** | Revenue and billing belong solely to AImHighAI's backend and Stripe Checkout. Zero marketing agents hold Stripe keys. |
| **`/api/orchestrator` & `/api/smart-followup`** | Authenticated customer pipeline routes; automated scheduling is owned by Vercel Cron (`/api/cron/pipeline-tick`). |
| **Supabase `SERVICE_ROLE_KEY`** | Server-only database secret. Never place it in Hermes, OpenClaw, Grok, or Polsia. |

---

## 6. Brand Voice & Offer Ladder Reference (All Agents Must Obey)

### The Canonical 4-Plan Offer Ladder

Every marketing draft must quote ONLY these exact plans and prices (single source of truth: `backend/lib/offers.ts`):

| Plan ID | Plan Name | Price | Who It Fixes |
| :--- | :--- | :--- | :--- |
| `site_build` | **Website build + monthly care** | **$497 setup + $49/mo** | Shops with no website or only a free page-builder site (Wix/Google Sites/Facebook-only) |
| `review_growth` | **Review growth plan** | **$197/mo** | Shops with fewer than 20 Google reviews or under 4.0 stars |
| `missed_call` | **Missed-call text-back** | **$197/mo** | 24-hour or emergency trade shops losing unanswered calls to the next listing |
| `local_seo` | **Google profile & local SEO management** | **$497/mo** | Established shops (50+ reviews) defending top Google Maps positions |

- **Billing clarity:** Prices are shown upfront before checkout. No long-term contracts on monthly plans. Cancel anytime via **Settings -> Manage Billing** or by emailing `amber@aimhighai.io`.
- **Voice contract:** Consequence-first, plain English, realistic trade math with visible assumptions (example: *"3 missed `$450` drain calls a week at a 50% booking rate is ~$2,900/month left on the table"*).
- **Banned hype words (automatic reject):** Never use `supercharge`, `unleash`, `AI-powered`, `seamless`, `10x`, `game-changer`, `revolutionize`, `skyrocket`, `crush it`, or `leverage`.

---

## 7. Daily Staggered Schedule (Zero Collisions)

| Time (Local) | Agent | Job |
| :--- | :--- | :--- |
| **Every 6 hours** | **Vercel Cron** (`Antigravity`) | Runs `/api/cron/pipeline-tick` for overdue invoice reminders & approved follow-ups |
| **07:30 daily** | **Grok Scheduled Task** | Mines live X pain points for today's trade, outputs 3 hooks + 1 competitor angle + JSON handoff |
| **08:30 & 15:30 daily** | **Hermes Agent** | Reads state + Grok handoff, drafts 1 sharpened post/hook, pings Telegram for 1-tap approval |
| **10:00 Mon–Sat** | **OpenClaw** | Advances 1 step on the 4-channel queue (Pinterest -> Quora -> Reddit -> YouTube) under `$1.50/day` cap |
| **Sunday 18:00** | **Founder (10-min review)** | Reviews `optins` UTM tags, approves/rejects queued drafts, checks `https://www.aimhighai.io/api/health` |

---

## 8. File Index for This Ops Pack

- **Hermes Agent:**
  - [SKILL.md](./hermes/SKILL.md) — Stateful `aimhighai-growth-loop` skill with Telegram approval gate
  - [config.example.yaml](./hermes/config.example.yaml) — Ready-to-copy config with MCP wiring and concurrency limits
  - [directive-cron.md](./hermes/directive-cron.md) — Copy-pasteable cron directive & env-drift fix
- **OpenClaw:**
  - [openclaw.example.json](./openclaw/openclaw.example.json) — Hard budget caps, cheap-router + frontier-synthesis split, MCP bridge
  - [directive-cron.md](./openclaw/directive-cron.md) — Stateful 4-channel rotation obeying `GROWTH-PLAYBOOK.md` anti-ban rules
- **Grok:**
  - [recurring-task-directive.md](./grok/recurring-task-directive.md) — Tool-bounded daily scout prompt + Hermes handoff JSON
- **Polsia AI:**
  - [polsia-guardrails.md](./polsia-guardrails.md) — Strict sandbox rules & 14-day keep-vs-cancel ROI scorecard
