import { useState } from 'react'
import {
  MapPin,
  Star,
  Globe,
  PhoneMissed,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  FileCheck2,
  CreditCard,
  Mail,
} from 'lucide-react'
import { startOfferCheckout } from '@/lib/api'
import { BrandLogo } from '@/components/brand/BrandLogo'

type PlanId = 'missed_call' | 'review_growth' | 'site_build' | 'local_seo'

const PLANS: Array<{
  id: PlanId
  name: string
  price: string
  per: string
  setup: string
  featured?: boolean
  pitch: string
  points: string[]
}> = [
  {
    id: 'missed_call',
    name: 'Missed-call text-back',
    price: '$197',
    per: '/mo',
    setup: 'No setup fee',
    pitch:
      'Every unanswered call triggers an instant text back so callers book with the business instead of dialing the next listing on Google.',
    points: [
      'Replies in seconds, 24/7',
      'Works with the existing business number',
      'Live in 48 hours',
    ],
  },
  {
    id: 'review_growth',
    name: 'Review growth',
    price: '$197',
    per: '/mo',
    setup: 'No setup fee',
    featured: true,
    pitch:
      'Automatic review requests after every completed job so the shop climbs past competitors with more 5-star reviews.',
    points: [
      'Text and email review requests',
      'Routes unhappy feedback privately first',
      'Monthly review progress report',
    ],
  },
  {
    id: 'site_build',
    name: 'Website + monthly care',
    price: '$497',
    per: ' setup',
    setup: 'then $49/mo',
    pitch:
      'A fast, mobile-first service website built in 7 days with a clear tap-to-call button and ongoing hosting included.',
    points: [
      'Built and launched in 7 days',
      'Hosting, updates, and fixes included',
      'Built to turn mobile searches into calls',
    ],
  },
  {
    id: 'local_seo',
    name: 'Google profile & local SEO',
    price: '$497',
    per: '/mo',
    setup: 'No setup fee',
    pitch:
      'Ongoing Google Business Profile and local citation work each month to earn and hold top-3 map visibility.',
    points: [
      'Weekly profile posts and job photos',
      'Listing and citation cleanup',
      'Monthly map ranking report',
    ],
  },
]

const LEAKS = [
  {
    icon: MapPin,
    title: 'Google Maps',
    text: 'If a shop sits outside the top 3 when someone nearby searches, most urgent callers pick a competitor before scrolling.',
  },
  {
    icon: Star,
    title: 'Reviews',
    text: 'Nine reviews next to a competitor with ninety makes homeowners hesitate — even if the smaller shop does better work.',
  },
  {
    icon: Globe,
    title: 'Website',
    text: 'No website, a broken link, or a slow phone page sends ready-to-book callers back to the search results.',
  },
  {
    icon: PhoneMissed,
    title: 'Missed calls',
    text: 'When a tech is on a job and cannot pick up, most callers hang up instead of leaving voicemail and dial the next number.',
  },
]

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Pull real businesses & score gaps',
    detail:
      'Choose a trade and city. AImHighAI.io pulls live Google Maps listings, checks website, reviews, rating, and hours, and ranks the biggest fixable leaks.',
  },
  {
    num: '02',
    title: 'Review the matched offer & draft',
    detail:
      'Every prospect is matched to one concrete offer and a short, fact-based email draft. Nothing sends until you verify and approve the lead.',
  },
  {
    num: '03',
    title: 'Bill via Stripe after they say yes',
    detail:
      'Send a hosted Stripe invoice for one-time setup or start a monthly subscription with setup on the first invoice — editable prices, zero guesswork.',
  },
]

const FAQ: Array<[string, string]> = [
  [
    'Does AImHighAI.io send emails without my approval?',
    'No. Every newly discovered lead starts unverified and is blocked from outreach and invoicing until you review its real Google Maps details and mark it verified.',
  ],
  [
    'Who is AImHighAI.io built for?',
    'Primary platform: agencies, freelancers, and local marketers who sell websites, review growth, missed-call text-back, or local SEO to trades and service businesses. Local business owners can also run the free 30-second Lead Leak Audit directly.',
  ],
  [
    'How does billing work, and how do I cancel?',
    'All prices are shown upfront before checkout. One-time offers send a Stripe invoice; monthly plans renew monthly until cancelled. You can cancel anytime from Settings → Manage Billing (Stripe Customer Portal) or by emailing amber@aimhighai.io — cancellation stops future renewals at the end of your current period.',
  ],
  [
    'Can I edit the offer prices inside my agency pipeline?',
    'Yes. The four default offers ($197/mo missed-call text-back, $197/mo review growth, $497 setup + $49/mo website care, and $497/mo local SEO) can be adjusted in your workspace settings.',
  ],
  [
    'Own a local service business — is the Lead Leak Audit really free?',
    'Yes. No card and no contract. Enter your business name and city at /free-audit to pull live Google Maps data, compare against top local competitors, and see your top 3 fixes in about 30 seconds.',
  ],
]

export function Landing() {
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)

  const handlePlanCheckout = async (planId: PlanId) => {
    setLoadingPlan(planId)
    setCheckoutError(null)
    try {
      const url = await startOfferCheckout(planId)
      window.location.href = url
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Could not start checkout. Please try again.'
      setCheckoutError(message)
      setLoadingPlan(null)
    }
  }

  return (
    <div className="min-h-screen bg-[#07080A] text-zinc-200 selection:bg-[#DC2626]/30 selection:text-white">
      {/* Sticky Obsidian Command Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#07080A]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-4">
          <a href="/" aria-label="AImHighAI.io Home" className="focus:outline-none">
            <BrandLogo size="md" />
          </a>
          <nav className="flex items-center gap-5 text-sm">
            <a href="#workflow" className="hidden md:inline text-zinc-400 hover:text-white transition-colors">
              How it works
            </a>
            <a href="#plans" className="hidden md:inline text-zinc-400 hover:text-white transition-colors">
              Plans
            </a>
            <a href="/free-audit" className="hidden sm:inline text-zinc-400 hover:text-white transition-colors">
              Free Audit
            </a>
            <a href="/about" className="hidden lg:inline text-zinc-400 hover:text-white transition-colors">
              About
            </a>
            <a href="/contact" className="hidden lg:inline text-zinc-400 hover:text-white transition-colors">
              Contact
            </a>
            <a href="/login" className="text-zinc-300 hover:text-white font-medium transition-colors">
              Sign in
            </a>
            <a
              href="/login"
              className="rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold px-4 py-2 transition-colors border border-white/10"
            >
              Get Started
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section — Agency / Freelancer Primary Path + Live Scored Lead Preview */}
        <section className="relative overflow-hidden border-b border-white/[0.08]">
          {/* Subtle radar emerald ambient glow + tactical grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 60% 45% at 50% 0%, rgba(16,185,129,0.12) 0%, rgba(6,78,59,0.06) 38%, rgba(7,8,10,0) 75%)',
            }}
          />

          <div className="relative max-w-6xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              {/* Left Column: Outcome-Led Headline & Primary CTA */}
              <div className="lg:col-span-6 text-left">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-950/40 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 tracking-wide">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                  FOR AGENCIES &amp; LOCAL-SERVICE FREELANCERS
                </div>

                <h1
                  className="mt-6 text-3xl sm:text-5xl font-extrabold text-white leading-[1.08] tracking-tight"
                  style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
                >
                  Find local businesses with visible revenue leaks—know what to sell and approve the outreach in minutes.
                </h1>

                <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl">
                  Pull real Google Maps listings for any trade and city, score verifiable gaps (no website, thin reviews, missed calls), match each prospect to one clear offer, review the draft before anything sends, and bill through Stripe once they say yes.
                </p>

                <div className="mt-8 flex flex-col sm:flex-row gap-3">
                  <a
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-base px-6 py-4 transition-colors shadow-[0_0_30px_rgba(220,38,38,0.25)] border border-white/10"
                  >
                    Find My First Qualified Prospect
                    <ArrowRight className="w-5 h-5" />
                  </a>
                  <a
                    href="#plans"
                    className="inline-flex items-center justify-center rounded-xl border border-white/[0.12] bg-[#111317] hover:bg-[#16191F] hover:border-white/25 text-white font-semibold text-base px-6 py-4 transition-colors"
                  >
                    View Offer Plans
                  </a>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Nothing sends until you verify the lead
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-emerald-400" />
                    Bill through Stripe only after &ldquo;yes&rdquo;
                  </span>
                </div>

                {/* Cleanly Separated Local Business Path */}
                <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#111317]/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm">
                    <span className="text-zinc-300 font-medium">Own a local service business?</span>{' '}
                    <a
                      href="/free-audit"
                      className="text-[#EF4444] hover:text-red-300 font-semibold underline underline-offset-4"
                    >
                      Run your free 30-second Lead Leak Audit &rarr;
                    </a>
                  </div>
                  <a
                    href="/missed-call-calculator"
                    className="text-xs text-zinc-400 hover:text-white whitespace-nowrap"
                  >
                    Or calculate missed-call cost
                  </a>
                </div>
              </div>

              {/* Right Column: Realistic Scored Lead & Matched Offer Preview Card */}
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-white/[0.10] bg-[#111317] shadow-2xl overflow-hidden">
                  {/* Card Top Bar */}
                  <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.08] bg-[#16191F]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0" />
                      <div className="truncate">
                        <p className="text-sm font-bold text-white truncate">
                          Riverbend Plumbing &amp; Drain
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          Hattiesburg, MS &middot; Google Maps Verified Listing
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-md bg-[#DC2626]/15 border border-[#DC2626]/35 px-2.5 py-1 text-xs font-bold text-red-300 font-mono">
                        LEAK SCORE 88/100
                      </span>
                    </div>
                  </div>

                  {/* 4-Stage Evidence -> Action Breakdown */}
                  <div className="p-5 space-y-4">
                    {/* 1. FACT */}
                    <div className="rounded-xl border border-white/[0.07] bg-[#0A0B0E] p-3.5">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                        <span>1. Fact (Live Google Maps Signal)</span>
                        <span className="text-emerald-400 font-mono">VERIFIED</span>
                      </div>
                      <p className="text-sm text-white font-medium">
                        4.1&#9733; rating &middot; 9 reviews &middot; No website listed &middot; Advertises 24/7 emergency service
                      </p>
                    </div>

                    {/* 2. CONSEQUENCE */}
                    <div className="rounded-xl border border-white/[0.07] bg-[#0A0B0E] p-3.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-red-400 mb-1.5">
                        2. Consequence (Why Revenue Is Leaking)
                      </p>
                      <p className="text-sm text-zinc-300 leading-relaxed">
                        Top 3 Hattiesburg competitors average 94 reviews with tap-to-call mobile pages. Homeowners with burst pipes skip listings without a website and call the next shop if voicemail picks up.
                      </p>
                    </div>

                    {/* 3. MATCHED OFFER */}
                    <div className="rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/[0.07] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-red-300">
                          3. Matched Offer
                        </p>
                        <p className="text-sm font-bold text-white mt-0.5">
                          Website + Monthly Care
                        </p>
                        <p className="text-xs text-zinc-400">
                          Secondary upsell: Missed-Call Text-Back ($197/mo)
                        </p>
                      </div>
                      <div className="sm:text-right font-mono">
                        <p className="text-base font-bold text-white">$497 setup</p>
                        <p className="text-xs text-zinc-400">then $49/mo</p>
                      </div>
                    </div>

                    {/* 4. READY-TO-APPROVE OUTREACH */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#0A0B0E] p-3.5">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          4. Ready-to-Approve Outreach
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <FileCheck2 className="w-3 h-3" />
                          Held for your approval
                        </span>
                      </div>
                      <p className="text-xs font-mono text-zinc-400 mb-1.5">
                        Subject: Quick note on Riverbend Plumbing&rsquo;s Google listing in Hattiesburg
                      </p>
                      <p className="text-sm text-zinc-300 leading-relaxed">
                        &ldquo;Hi — saw Riverbend Plumbing on Google Maps with a 4.1 rating and 9 reviews, but no website linked for 24/7 emergency callers. I mocked up a fast mobile call-first page so Hattiesburg homeowners can tap to call in one click. Want me to send the preview link?&rdquo;
                      </p>
                      <div className="mt-3 pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                        <span className="text-xs text-zinc-500">
                          Opt-out link attached &middot; Preview site ready
                        </span>
                        <a
                          href="/login"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold px-3.5 py-2 transition-colors"
                        >
                          Approve in Workspace
                          <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* The 4 Verifiable Revenue Leaks */}
        <section className="max-w-6xl mx-auto px-6 py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-[#EF4444]">
              Signal-first prospecting
            </p>
            <h2
              className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
            >
              The 4 visible leaks every local owner already feels
            </h2>
            <p className="mt-3 text-zinc-400">
              Instead of pitching vague retainers, AImHighAI.io scores four concrete gaps straight from public listings so every conversation starts with facts.
            </p>
          </div>

          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LEAKS.map(({ icon: Icon, title, text }) => (
              <div
                key={title}
                className="rounded-2xl border border-white/[0.08] bg-[#111317] p-6 hover:border-white/[0.16] transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-[#DC2626]/12 border border-[#DC2626]/25 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-[#EF4444]" />
                </div>
                <h3 className="mt-4 font-semibold text-white text-lg">{title}</h3>
                <p className="mt-2 text-zinc-400 text-sm leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3-Step Operator Workflow */}
        <section id="workflow" className="border-y border-white/[0.08] bg-[#0A0B0E]">
          <div className="max-w-6xl mx-auto px-6 py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Human-approved pipeline
              </p>
              <h2
                className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight"
                style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
              >
                From blank city to ready-to-approve outreach in three steps
              </h2>
            </div>

            <ol className="mt-8 grid md:grid-cols-3 gap-5">
              {WORKFLOW_STEPS.map((step) => (
                <li
                  key={step.num}
                  className="rounded-2xl border border-white/[0.08] bg-[#111317] p-6"
                >
                  <span className="font-mono text-sm font-bold text-[#EF4444]">
                    STEP {step.num}
                  </span>
                  <h3 className="mt-2 font-semibold text-white text-lg">{step.title}</h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{step.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Offer Ladder Plans — All 4 Canonical Plans Wired to /api/stripe/offer-checkout */}
        <section id="plans" className="max-w-6xl mx-auto px-6 py-16">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-widest text-[#EF4444]">
              Canonical Offer Ladder
            </p>
            <h2
              className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
            >
              Clear plans with upfront pricing
            </h2>
            <p className="mt-3 text-zinc-400">
              Start any done-for-you fix directly through Stripe Checkout, or sign in to use these four offers (with editable prices) inside your agency pipeline.
            </p>
          </div>

          {checkoutError && (
            <div className="mt-6 max-w-xl mx-auto rounded-xl border border-red-500/35 bg-red-950/40 px-4 py-3 text-sm text-red-200 text-center">
              {checkoutError} You can also{' '}
              <a href="/free-audit" className="underline text-white font-semibold">
                run the free audit
              </a>{' '}
              or email{' '}
              <a href="mailto:amber@aimhighai.io" className="underline text-white font-semibold">
                amber@aimhighai.io
              </a>
              .
            </div>
          )}

          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLANS.map((p) => (
              <div
                key={p.id}
                className={`rounded-2xl border p-6 flex flex-col ${
                  p.featured
                    ? 'border-[#DC2626]/60 bg-gradient-to-b from-[#DC2626]/[0.10] to-[#111317]'
                    : 'border-white/[0.08] bg-[#111317]'
                }`}
              >
                {p.featured ? (
                  <span className="self-start rounded-full bg-[#DC2626]/20 border border-[#DC2626]/40 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-300 mb-3">
                    Most popular
                  </span>
                ) : (
                  <span className="self-start text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-3">
                    Done-for-you offer
                  </span>
                )}
                <h3 className="font-semibold text-white text-lg">{p.name}</h3>
                <p className="mt-3">
                  <span className="text-3xl font-extrabold text-white">{p.price}</span>
                  <span className="text-zinc-400 text-sm">{p.per}</span>
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">{p.setup}</p>
                <p className="mt-3 text-sm text-zinc-400 leading-relaxed">{p.pitch}</p>
                <ul className="mt-4 space-y-2 text-sm text-zinc-300 flex-1">
                  {p.points.map((pt) => (
                    <li key={pt} className="flex gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => handlePlanCheckout(p.id)}
                  disabled={loadingPlan !== null}
                  className={`mt-6 inline-flex items-center justify-center gap-2 rounded-lg font-semibold py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-60 ${
                    p.featured
                      ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                      : 'bg-[#16191F] hover:bg-[#DC2626] text-white border border-white/[0.12] hover:border-[#DC2626]'
                  }`}
                >
                  {loadingPlan === p.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Opening checkout&hellip;
                    </>
                  ) : (
                    'Get started'
                  )}
                </button>
              </div>
            ))}
          </div>

          {/* Transparent Billing & Cancellation Clarity */}
          <div
            id="how-billing-works"
            className="mt-8 rounded-2xl border border-white/[0.08] bg-[#111317] p-6 sm:p-8"
          >
            <div className="grid md:grid-cols-3 gap-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  How billing works
                </p>
                <h3 className="mt-1.5 text-base font-bold text-white">
                  Bill only after &ldquo;yes&rdquo;
                </h3>
                <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                  One-time setup offers send a Stripe hosted invoice. Monthly plans bill via Stripe with any setup fee on the first invoice. Every price is shown before payment.
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  No long-term lock-in
                </p>
                <h3 className="mt-1.5 text-base font-bold text-white">
                  Cancel anytime in Settings &rarr; Manage Billing
                </h3>
                <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                  Open <strong>Settings &rarr; Manage Billing</strong> inside your account to manage cards or cancel via the Stripe Customer Portal, stopping future renewals at period end.
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Direct human support
                </p>
                <h3 className="mt-1.5 text-base font-bold text-white">
                  Questions before you start?
                </h3>
                <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                  Email{' '}
                  <a
                    href="mailto:amber@aimhighai.io"
                    className="text-white underline underline-offset-4 hover:text-red-300"
                  >
                    amber@aimhighai.io
                  </a>{' '}
                  or read our full{' '}
                  <a
                    href="/about#billing"
                    className="text-white underline underline-offset-4 hover:text-red-300"
                  >
                    billing &amp; cancellation breakdown
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Plain-English FAQ */}
        <section className="max-w-3xl mx-auto px-6 py-12">
          <h2
            className="text-3xl font-bold text-white text-center"
            style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
          >
            Straight answers
          </h2>
          <div className="mt-8 space-y-3">
            {FAQ.map(([q, a]) => (
              <details
                key={q}
                className="rounded-xl border border-white/[0.08] bg-[#111317] p-5 group"
              >
                <summary className="font-semibold text-white cursor-pointer list-none flex items-center justify-between gap-4">
                  <span>{q}</span>
                  <span className="text-zinc-500 group-open:rotate-45 transition-transform text-xl leading-none">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-zinc-400 leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final Dual CTA Band */}
        <section className="max-w-5xl mx-auto px-6 pt-8 pb-20">
          <div className="rounded-2xl border border-[#DC2626]/30 bg-gradient-to-br from-[#16191F] via-[#111317] to-[#0A0B0E] p-8 sm:p-12 text-center">
            <h2
              className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
            >
              Stop guessing who needs help. Start with real Google Maps facts.
            </h2>
            <p className="mt-3 text-zinc-400 max-w-xl mx-auto">
              Pull your first scored local prospect in minutes — or run a free 30-second Lead Leak Audit on your own local business.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
              <a
                href="/login"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-base px-7 py-4 transition-colors"
              >
                Find My First Qualified Prospect
                <ArrowRight className="w-5 h-5" />
              </a>
              <a
                href="/free-audit"
                className="inline-flex items-center justify-center rounded-xl border border-white/[0.14] bg-[#07080A] hover:bg-[#16191F] text-white font-semibold text-base px-7 py-4 transition-colors"
              >
                Run Free 30-Second Lead Leak Audit
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer with Full Trust, Tool, and Legal Navigation */}
      <footer className="border-t border-white/[0.08] bg-[#0A0B0E] py-10 px-6 text-sm text-zinc-400">
        <div className="max-w-6xl mx-auto flex flex-col gap-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <a href="/" aria-label="AImHighAI.io Home">
                <BrandLogo size="sm" />
              </a>
              <a
                href="mailto:amber@aimhighai.io"
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#EF4444]" />
                amber@aimhighai.io
              </a>
            </div>

            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
              <a href="/about" className="hover:text-white transition-colors">About</a>
              <a href="/contact" className="hover:text-white transition-colors">Contact</a>
              <a href="/free-audit" className="hover:text-white transition-colors">Free Audit</a>
              <a href="/missed-call-calculator" className="hover:text-white transition-colors">Calculator</a>
              <a href="/guides/plumbers-missed-calls" className="hover:text-white transition-colors">Guide</a>
              <a href="/privacy" className="hover:text-white transition-colors">Privacy</a>
              <a href="/terms" className="hover:text-white transition-colors">Terms</a>
              <a href="/disclaimer" className="hover:text-white transition-colors">Disclaimers</a>
              <a href="/security" className="hover:text-white transition-colors">Security</a>
              <a href="/login" className="hover:text-white transition-colors">Sign in</a>
            </nav>
          </div>

          <div className="border-t border-white/[0.06] pt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-zinc-500">
            <p>&copy; 2026 AImHighAI.io. All rights reserved.</p>
            <p>
              Results vary and are not guaranteed. Some links are affiliate links; we may earn a commission at no extra cost to you.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
