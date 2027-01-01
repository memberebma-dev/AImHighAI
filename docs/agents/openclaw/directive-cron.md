# OpenClaw Budget-Capped Channel Execution Directive (AImHighAI.io)

Plain-English guide to stop OpenClaw from burning API credits in infinite retry loops and turn it into a predictable, penny-pinching channel executor obeying every anti-ban rule in `docs/GROWTH-PLAYBOOK.md`.

---

## 1. Why OpenClaw Burns Budgets by Default (And How This Setup Fixes It)

Out of the box, OpenClaw runs a single expensive frontier model for every step (reading JSON, checking URLs, retrying failed tools, formatting markdown) with no daily ceiling and no cursor file. One stuck cron tick can burn $10+ overnight while producing zero usable drafts.

`openclaw.example.json` kills that behavior with 4 hard brakes:
1. **Hard loop caps:** `maxIterations: 6`, `maxToolCallsPerRun: 8`, `retryOnToolError: 0`, `allowConcurrentRuns: false`.
2. **Two-tier model routing:** Cheap/fast router model (`openai/gpt-4o-mini`) handles state reading, dedupe checks, UTM formatting, and JSON writes; the frontier model (`anthropic/claude-sonnet-4`) is capped at **1 synthesis call per run**.
3. **Hard daily spend brake:** `dailyBudgetUsd: 1.50` and `dailyTokenLimit: 120000` with `onBudgetExceeded: "halt_and_notify"`.
4. **Stateful cursor queue:** Every cron tick completes **1 channel step** (`pinterest` -> `quora` -> `reddit` -> `youtube`), advances `step_index`, writes disk state atomically, and exits.

---

## 2. One-Time Setup (5 Minutes)

1. **Create your local OpenClaw folder:**
   ```bash
   mkdir -p ~/aimhighai-openclaw/state ~/aimhighai-openclaw/drafts
   ```
2. **Copy `docs/agents/openclaw/openclaw.example.json` to `~/aimhighai-openclaw/openclaw.json`.**
3. **Create a locked `.env` file (`chmod 600 ~/aimhighai-openclaw/.env`):**
   ```bash
   OPENROUTER_API_KEY=replace_with_your_openrouter_key
   GITHUB_READONLY_TOKEN=replace_with_fine_grained_readonly_token
   TELEGRAM_BOT_TOKEN=replace_with_your_telegram_bot_token
   FOUNDER_TELEGRAM_CHAT_ID=replace_with_your_numeric_telegram_chat_id
   ```
   > Never place `STRIPE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `TREG_TOKEN` in OpenClaw's `.env`.
4. **Initialize `~/aimhighai-openclaw/state/openclaw_channel_cursor.json`:**
   ```json
   {
     "schema_version": 1,
     "channel_queue": ["pinterest", "quora", "reddit", "youtube"],
     "step_index": 0,
     "niche_queue": ["plumbers", "hvac", "roofers", "agencies"],
     "niche_index": 0,
     "week_key": "2027-W01",
     "pins_drafted_this_week": 0,
     "last_run_iso": null,
     "completed_slugs": [],
     "telemetry_fallback_log": []
   }
   ```
5. **Verify the MCP server bridge before enabling cron:**
   ```bash
   cd ~/aimhighai-openclaw
   openclaw mcp status
   ```
   Confirm `filesystem` and `github_readonly` both report connected with read-only GitHub permissions.

---

## 3. Copy-Pasteable OpenClaw Recurring Cron Directive

Schedule OpenClaw **once per day Monday–Saturday at 10:00 AM local time** (`0 10 * * 1-6`) using this exact directive:

```text
Execute ONE bounded channel-execution step for AImHighAI.io (`https://www.aimhighai.io`, `amber@aimhighai.io`).

STRICT EXECUTION ORDER:
1. HEALTH CHECK: Call `GET https://www.aimhighai.io/api/health` (timeout 8s, 0 retries). If `healthy` is not `true`, send a 1-line Telegram alert and stop immediately.
2. READ CURSOR: Read `./state/openclaw_channel_cursor.json`. Check `channel = channel_queue[step_index]` and `niche = niche_queue[niche_index]`.
3. DEDUPE CHECK: Pick a fresh topic slug not present in `completed_slugs` (last 30 days).
4. GENERATE STRICTLY ONE CHANNEL PACKET (max 1 frontier synthesis call) obeying `docs/GROWTH-PLAYBOOK.md` anti-ban rules:
   - If `channel == "pinterest"`:
     * Check `pins_drafted_this_week < 8` (if >= 8, skip Pinterest cleanly and advance cursor).
     * Output 2 vertical pins (`1000x1500` visual brief + keyword title + plain-English description + canonical UTM link `utm_source=openclaw&utm_medium=pinterest&utm_campaign=pinterest_<niche>_<YYYYMMDD>`).
   - If `channel == "quora"`:
     * Output 1 complete, genuinely helpful answer using real trade math (plumbers $350-$650 call, HVAC $450 repair / $6,500+ replacement, roofers $9,000-$18,000 job).
     * Place ONLY ONE link at the very bottom phrased as: `I wrote more on this here: https://www.aimhighai.io/<page>?utm_source=openclaw&utm_medium=quora&utm_campaign=quora_<niche>_<YYYYMMDD>`.
   - If `channel == "reddit"`:
     * Output 1 value-first comment draft for an aged account with NO link by default.
     * Include an optional "ONLY if OP explicitly asks for a calculator/tool and sub rules allow links" line pointing to `https://www.aimhighai.io/missed-call-calculator?utm_source=openclaw&utm_medium=reddit&utm_campaign=reddit_<niche>_<YYYYMMDD>`.
   - If `channel == "youtube"`:
     * Output 1 genuinely useful comment draft containing ZERO links (YouTube auto-hides comments with links; the channel profile carries `https://www.aimhighai.io/`).
     * Output 1 45-second YouTube Short script (consequence-first hook -> dollar math -> one Offer Ladder fix -> "Free audit link in bio").
5. VOICE & OFFER CHECK (default cheap router model):
   - Zero banned hype words (`supercharge`, `unleash`, `AI-powered`, `seamless`, `10x`, `game-changer`, `revolutionize`, `skyrocket`, `crush it`, `leverage`).
   - Exact Offer Ladder prices only: Website build + monthly care ($497 setup + $49/mo), Review growth ($197/mo), Missed-call text-back ($197/mo), Local SEO ($497/mo).
   - No Bitly or link shorteners.
6. SAVE & ADVANCE STATE:
   - Save draft markdown to `./drafts/<YYYYMMDD>-<channel>-<niche>.md`.
   - Update `./state/openclaw_channel_cursor.json`: append slug to `completed_slugs` (keep last 100), advance `step_index = (step_index + 1) % 4`, advance `niche_index` when `step_index` wraps to `0`, and update `last_run_iso`.
   - Only after Amber approves/marks a draft published, fire one non-blocking `POST https://www.aimhighai.io/api/analytics/event` (0 retries; log locally on failure) with `{ "event": "outreach_approved", "source": "openclaw", "niche": "<niche>", "offerId": "<offer_id>", "metadata": { "channel": "<channel>", "utm_campaign": "<channel>_<niche>_<YYYYMMDD>" } }`.
7. NOTIFY FOUNDER: Send a compact Telegram message summarizing the saved draft path and copy-paste snippet for Amber's manual approval before posting.

NEVER call `/api/optin`. NEVER push to GitHub. NEVER exceed 6 iterations or $1.50/day.
```

---

## 4. Safe Cron Wrapper Command (Prevents Overlapping Runs)

```cron
0 10 * * 1-6 /usr/bin/flock -n /tmp/openclaw-aimhighai.lock /bin/bash -lc 'cd "$HOME/aimhighai-openclaw" && set -a && source .env && set +a && openclaw run --config openclaw.json --prompt-file directive.txt >> openclaw-cron.log 2>&1'
```

---

## 5. Quick Anti-Ban Summary (From `docs/GROWTH-PLAYBOOK.md`)

| Channel | Link Policy | Weekly Pace | Approval Rule |
| :--- | :--- | :--- | :--- |
| **Pinterest** | Links expected (canonical `www.aimhighai.io` + UTM, no Bitly) | 5–8 pins/week (`1000×1500` vertical) | Founder approves pin batch |
| **Quora** | Full answer first; 1 link at bottom ("I wrote more on this here") | 1–2 answers/week | Founder posts manually |
| **Reddit** | Mostly **no links**; link only when asked for a tool/calculator & sub allows | 1–2 helpful comments/week | Founder checks sub rules & posts |
| **YouTube** | **ZERO links in comments** (auto-hidden); channel profile holds `https://www.aimhighai.io/` | 1–2 comments + 1 Short/week | Founder posts manually |
