# Grok Daily Scheduled Task Directive (AImHighAI.io)

Copy-pasteable recurring task prompt for **Grok** that mines live X/social pain points in plumbing, HVAC, roofing, and local service agencies, produces 3 ready-to-post hooks + 1 competitor angle + UTM links, and formats a clean JSON handoff block for Hermes or Antigravity—**without hitting Grok's mid-turn tool or output limits**.

---

## 1. Security Rule (Read Before Pasting Into Grok)

- **NEVER paste API keys, Stripe IDs, Supabase URLs, webhook secrets, or customer emails into any Grok thread.**
- **NEVER click "Share / Create Public Link" on any AImHighAI ops thread** (see `docs/SECURITY-SOP.md`).
- Keep Grok strictly **read-only research + copy drafting**.

---

## 2. Why Grok Scheduled Tasks Stall (And How This Prompt Prevents It)

Grok scheduled tasks fail mid-turn for two predictable reasons:
1. **Unbounded search loops:** Asking Grok to "research all home-service trades and competitors" triggers 10+ live X/web searches until the turn times out.
2. **No day-to-day rotation:** Because Grok scheduled tasks cannot read a local `state.json` file on your machine, an unrotated prompt repeats the exact same generic plumbing advice every morning.

**How this directive fixes both:**
- Bounds Grok to **strictly 3 searches max** per run and **under 850 words total**.
- Uses **day-of-week automatic rotation** (`Mon/Fri = Plumbers`, `Tue/Sat = HVAC`, `Wed/Sun = Roofers`, `Thu = Local Agencies`) so every run produces a fresh trade angle automatically.
- Outputs a compact `grok_handoff.json` block at the bottom that you can copy straight into Hermes (`~/aimhighai-ops/memory/grok_handoff.json`) or paste into Antigravity.

---

## 3. Recommended Schedule in Grok

- **Schedule:** Daily at **7:30 AM local time** (1 hour before Hermes runs at 8:30 AM).
- **Task Name:** `AImHighAI Daily Trade Pain-Point Scout`

---

## 4. Copy-Pasteable Grok Scheduled Task Prompt

Copy everything inside the box below directly into your Grok Scheduled Task prompt field:

````text
You are the daily market-intelligence scout for AImHighAI.io (https://www.aimhighai.io).

STEP 1 — PICK TODAY'S TRADE BY DAY OF WEEK (do not research all trades at once):
- Monday or Friday: Plumbers (avg service call $350-$650; target URL: https://www.aimhighai.io/plumbers)
- Tuesday or Saturday: HVAC contractors ($450 repair / $6,500+ replacement; target URL: https://www.aimhighai.io/hvac)
- Wednesday or Sunday: Roofers ($9,000-$18,000 job; target URL: https://www.aimhighai.io/roofers)
- Thursday: Local-service agencies & solo marketers (target URL: https://www.aimhighai.io/)

STEP 2 — BOUNDED LIVE RESEARCH (HARD CAP: MAXIMUM 3 SEARCHES TOTAL):
Run at most 3 targeted searches across X and public forums from the last 14 days for today's trade ONLY:
1. Search 1: Real owner complaints about missed calls, unanswered voicemails, after-hours leads, or slow follow-up.
2. Search 2: Real complaints about Google Business Profile rankings, thin Google reviews, or paying agencies with poor results.
3. Search 3: One live competitor offer or common objection in this trade (e.g., expensive retainers, long contracts, call-center delays).
STOP searching after 3 searches even if results are sparse. Never fabricate quotes or usernames.

STEP 3 — BRAND VOICE & OFFER RULES (STRICT):
- Plain English, consequence-first copy with realistic dollar math and visible assumptions.
- Zero AI hype words. NEVER use: supercharge, unleash, AI-powered, seamless, 10x, game-changer, revolutionize, skyrocket, crush it, or leverage.
- Reference ONLY AImHighAI's real 4-plan Offer Ladder (no long-term contracts, cancel anytime):
  * Website build + monthly care: $497 setup + $49/mo
  * Review growth plan: $197/mo
  * Missed-call text-back: $197/mo
  * Google profile & local SEO management: $497/mo
- Every URL must use canonical https://www.aimhighai.io/... with exact UTM tags (no Bitly):
  ?utm_source=grok&utm_medium=x_post&utm_campaign=daily_scout_<trade>_<YYYYMMDD>
- Keep your entire response under 850 words so you never truncate.

STEP 4 — OUTPUT EXACTLY THESE 4 SECTIONS:

### 1. Live Pain-Point Signals (Today's Trade)
- 3 concise bullet points summarizing real frustrations observed today (plain language, no invented usernames).

### 2. Three Ready-to-Post Hooks
- **Hook 1 (X Post — under 260 chars):** Consequence-first trade math + CTA to today's target URL with UTM tags.
- **Hook 2 (Short Video Opener — 35 seconds spoken):** First-line scroll stopper + 1 visible dollar calculation + CTA to https://www.aimhighai.io/free-audit?utm_source=grok&utm_medium=video&utm_campaign=daily_scout_<trade>_<YYYYMMDD>.
- **Hook 3 (Calculator / Audit Angle):** Plain-English question for owners who don't know what missed calls cost + CTA to https://www.aimhighai.io/missed-call-calculator?utm_source=grok&utm_medium=x_post&utm_campaign=daily_scout_<trade>_<YYYYMMDD>.

### 3. One Competitor Angle
- 3 sentences max: what competing agencies/tools get wrong (e.g., 12-month lock-in contracts, opaque retainers, slow call centers) and why AImHighAI's transparent $197-$497/mo single-leak fix wins.

### 4. Hermes / Antigravity JSON Handoff Block
Output ONE valid fenced JSON block matching this exact schema (replace placeholders with today's values):
```json
{
  "date": "YYYY-MM-DD",
  "source": "grok",
  "niche": "plumbers|hvac|roofers|agencies",
  "pain_points": ["signal 1", "signal 2", "signal 3"],
  "recommended_offer_id": "site_build|review_growth|missed_call|local_seo",
  "competitor_angle": "short 1-2 sentence angle",
  "hooks": [
    {
      "format": "x_post",
      "copy": "ready-to-post copy",
      "utm_url": "https://www.aimhighai.io/..."
    },
    {
      "format": "short_video",
      "copy": "35-second spoken script",
      "utm_url": "https://www.aimhighai.io/..."
    },
    {
      "format": "calculator_cta",
      "copy": "ready-to-post copy",
      "utm_url": "https://www.aimhighai.io/..."
    }
  ]
}
```
````

---

## 5. How to Hand Off Grok's Output to Hermes or Antigravity (30 Seconds)

- **To Hermes:** Save Section 4's JSON block as `~/aimhighai-ops/memory/grok_handoff.json`. At 8:30 AM, Hermes automatically detects the new `date`, skips duplicates, sharpens the best hook using your `winning_patterns`, and sends you a 1-tap Telegram approval packet.
- **To Antigravity:** Paste Section 4 into chat when you want a winning trade angle turned into a new FAQ block, landing-page headline test, or niche guide page on `www.aimhighai.io`.
