# AImHighAI.io

Find local service businesses with visible revenue leaks—know what to sell, approve the outreach in minutes, and bill through Stripe once they say yes.

- **Production site:** https://www.aimhighai.io
- **Support & billing:** amber@aimhighai.io

## What It Does

1. **Agency & Freelancer Command Center (`/login`, `/dashboard`):**
   - Discovers real local service businesses from Google Maps for a target niche and city.
   - Scores verifiable digital-presence gaps (missing/free website, thin reviews, low rating, 24-hour coverage without missed-call capture).
   - Matches each lead to one of four canonical offers (Website + monthly care, Review growth, Missed-call text-back, or Google profile & local SEO).
   - Generates preview assets and plain-English outreach drafts held behind a strict **human verification gate** before any email or invoice sends.
   - Bills one-time setup invoices and monthly subscriptions via Stripe.
2. **Public Local-Business Tools & Trust Pages (`public/`):**
   - `/free-audit` — 30-second Lead Leak Audit backed by live Google Maps lookups.
   - `/missed-call-calculator` — Interactive missed-call revenue leak calculator.
   - `/guides/plumbers-missed-calls` — Plain-English guide for plumbing & home-service owners.
   - `/about`, `/contact`, `/privacy`, `/terms`, `/disclaimer`, `/security`, `/404`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`.

## Architecture

- **Frontend:** Vite + React 18 + TypeScript + Tailwind CSS (`src/`).
- **Backend API:** Hono serverless API deployed on Vercel Functions under `/api` (`api/`, `backend/`).
- **Auth & Database:** Supabase (Auth + Postgres with row-level security).
- **Billing:** Stripe Checkout, Invoices, Subscriptions, and Customer Portal (`Settings → Manage Billing`).
- **Email & Discovery:** Resend for transactional/outreach email; Treg / Google Maps lookups for live business signals.
- **Routing (`vercel.json`):** `cleanUrls: true` serves static HTML pages directly, explicit SPA rewrites handle client-side app paths (`/login`, `/dashboard`, `/app`), and unknown URLs return `public/404.html` with a true HTTP `404`.

## Local Development

```bash
# Install dependencies
npm install

# Run the Vite frontend dev server
npm run dev
```

### Environment Variables

Configure these in `.env` locally and in Vercel Project Settings for production:

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — Frontend Supabase auth client
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — Backend database access
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` — Stripe Checkout, invoicing, and webhooks
- `RESEND_API_KEY` — Outbound email delivery
- `OPENAI_API_KEY` / `GROQ_API_KEY` — Draft & audit generation

## Scripts & Verification

```bash
# Type-check TypeScript
npm run lint:types

# Lint JS/TS and CSS
npm run lint:js
npm run lint:css

# Production build
npm run build

# Preview production build locally
npm run preview

# Dry-run IndexNow URL submission from public/sitemap.xml
node --experimental-strip-types scripts/indexnow.ts --dry-run
```

## Deployment

Deployed on Vercel from the primary repository branch. `vercel.json` enforces:

- Security headers (`HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`).
- `Content-Signal: search=yes, ai-input=yes, ai-train=no` across public routes.
- Explicit SPA rewrites so static pages and `public/404.html` resolve with accurate HTTP status codes.