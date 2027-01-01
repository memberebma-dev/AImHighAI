# Hermes Agent Recurring Cron Directive (AImHighAI.io)

Plain-English setup guide and copy-pasteable recurring directive so Hermes iterates cleanly twice a day without repeating topics, losing API keys in cron subshells, or publishing without your okay.

---

## 1. One-Time 5-Minute Setup (Fixes Cron Auth Drift Forever)

Most Hermes cron failures happen because API keys were typed in a terminal session instead of a locked `.env` file loaded on every scheduled run.

1. **Create your local Hermes ops folders:**
   ```bash
   mkdir -p ~/aimhighai-ops/memory ~/aimhighai-ops/drafts ~/.hermes/skills/aimhighai-growth-loop
   ```
2. **Copy the skill and config from this repo:**
   - Copy `docs/agents/hermes/SKILL.md` -> `~/.hermes/skills/aimhighai-growth-loop/SKILL.md`
   - Copy `docs/agents/hermes/config.example.yaml` -> `~/.hermes/config.yaml`
3. **Create a locked secrets file (`~/.hermes/.env`) and restrict permissions:**
   ```bash
   cat <<'EOF' > ~/.hermes/.env
   HERMES_WORKSPACE=/home/YOUR_USERNAME/aimhighai-ops
   OPENROUTER_API_KEY=replace_with_your_openrouter_key
   TELEGRAM_BOT_TOKEN=replace_with_your_telegram_bot_token
   FOUNDER_TELEGRAM_CHAT_ID=replace_with_your_numeric_telegram_chat_id
   GITHUB_READONLY_TOKEN=replace_with_fine_grained_readonly_token
   EOF
   chmod 600 ~/.hermes/.env
   ```
   > **Security rule:** Give `GITHUB_READONLY_TOKEN` **Contents: Read-only** on `memberebma-dev/AImHighAI` only. Never put `STRIPE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `TREG_TOKEN` in `~/.hermes/.env`.
4. **Create the starter state file:**
   Copy the starter JSON block from `docs/agents/hermes/SKILL.md` (Section 3) into `~/aimhighai-ops/memory/aimhighai_growth_state.json`.

---

## 2. Copy-Pasteable Hermes Recurring Cron Directive

Paste this exact prompt when creating your Hermes scheduled task (recommended schedule: **`30 8,15 * * *`** — 8:30 AM and 3:30 PM local time, 1 hour after Grok's 7:30 AM scout run):

```text
Run skill `aimhighai-growth-loop` for one bounded iteration.

Follow these rules strictly:
1. Check `GET https://www.aimhighai.io/api/health` first. If `healthy` is not `true`, alert Amber on Telegram and stop immediately.
2. Read `memory/aimhighai_growth_state.json`. Respect `daily_budget.max_runs_per_day` (stop immediately if already reached).
3. If `memory/grok_handoff.json` has a newer `date` than `cursor.last_grok_handoff_date`, use its pain points and competitor angle for today's draft.
4. Pick the next niche from `cursor.niches` (`plumbers` -> `hvac` -> `roofers` -> `agencies`) and verify the chosen `topic_slug` does NOT appear in the last 30 days of `dedupe_ledger`.
5. Use lessons from `winning_patterns` and avoid everything in `rejected_patterns`.
6. Draft at most 2 consequence-first pieces with visible trade math, exact AImHighAI Offer Ladder prices ($497+$49/mo site build, $197/mo review growth, $197/mo missed-call text-back, $497/mo local SEO), zero AI hype words, and canonical `https://www.aimhighai.io/...` links tagged with `utm_source=hermes`.
7. Save updated state atomically to `memory/aimhighai_growth_state.json` (cursor advanced, drafts logged as `awaiting_approval`).
8. Send ONE concise approval packet to Telegram with `APPROVE <id>`, `REJECT <id> <reason>`, and `EDIT <id> <note>` commands.
9. NEVER call `/api/optin`, NEVER push to GitHub, and NEVER publish externally before Amber replies `APPROVE <id>`.
```

---

## 3. Running via Hermes Built-In Scheduler or Linux `cron`

### Option A — Hermes Built-In Scheduler (Recommended)
```bash
hermes cron add \
  --name "aimhighai-growth-loop" \
  --schedule "30 8,15 * * *" \
  --timezone "America/Chicago" \
  --env-file "$HOME/.hermes/.env" \
  --prompt-file "$HOME/aimhighai-ops/hermes-prompt.txt"
```

### Option B — System `crontab` Wrapper (With Lockfile to Prevent Overlap)
```cron
30 8,15 * * * /usr/bin/flock -n /tmp/hermes-aimhighai.lock /bin/bash -lc 'set -a; source "$HOME/.hermes/.env"; set +a; hermes run --skill aimhighai-growth-loop --non-interactive >> "$HOME/aimhighai-ops/hermes-cron.log" 2>&1'
```

---

## 4. Fast Troubleshooting

| Symptom | Root Cause | 60-Second Fix |
| :--- | :--- | :--- |
| Hermes repeats the exact same plumbing post every morning | `memory/aimhighai_growth_state.json` wasn't writable or path mismatched | Check `HERMES_WORKSPACE` in `~/.hermes/.env` and verify `ls -l ~/aimhighai-ops/memory/aimhighai_growth_state.json` |
| Cron runs, then dies silently with `401 Unauthorized` | Cron subshell didn't load `~/.hermes/.env` | Use `--env-file` or `source "$HOME/.hermes/.env"` in crontab |
| Two runs collide and corrupt JSON | No concurrency lock | Keep `max_concurrent_runs: 1` in `config.yaml` and wrap system cron with `flock -n` |
| No Telegram ping arrives | Wrong `FOUNDER_TELEGRAM_CHAT_ID` or `/api/health` returned `503` | Test `curl -s https://www.aimhighai.io/api/health` and inspect `~/aimhighai-ops/hermes-cron.log` |
| Drafts feel repetitive after 2 weeks | No `APPROVE` / `REJECT` feedback logged | Reply `APPROVE <id>` or `REJECT <id> <reason>` in Telegram so `winning_patterns` and `rejected_patterns` evolve |
