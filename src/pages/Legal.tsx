import { Shield, Scale } from 'lucide-react'

export function PrivacyPolicy() {
  return (
    <div className="max-w-3xl mx-auto py-12 px-6 bg-[#07080A] text-zinc-300">
      <div className="flex items-center gap-3 mb-8 text-[#EF4444]">
        <Shield className="w-8 h-8" />
        <h1 className="text-3xl font-bold text-white tracking-tight">Privacy Policy</h1>
      </div>

      <div className="space-y-6 text-sm leading-relaxed">
        <section>
          <h2 className="text-lg font-semibold text-white mb-2">1. Data Collection</h2>
          <p>
            AImHighAI.io (<a href="https://www.aimhighai.io" className="text-[#EF4444] underline">www.aimhighai.io</a>) collects business information including company name, website, and public contact details from directories such as Google Maps, plus account details you provide when signing up. We prioritize data minimization and do not sell personal information.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">2. Approval-Gated Outreach</h2>
          <p>
            All outreach communications include clear opt-out instructions. By using AImHighAI.io, you agree to follow CAN-SPAM, TCPA, GDPR, and CCPA rules for business-to-business communications and honor opt-outs promptly.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">3. Lead Sourcing and Verification</h2>
          <p>
            Leads discovered via Google Maps or automated fallback lookups come from public business listings and may be incomplete. Every new lead starts marked &ldquo;Unverified&rdquo; and is blocked from outreach emails and invoices until you review it.
          </p>
          <p className="mt-2">
            Before any outreach or invoicing action runs for a lead, you must explicitly review and &ldquo;Verify&rdquo; that lead in the dashboard, confirming you have a legitimate basis for contacting it.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">4. Your Rights &amp; Contact</h2>
          <p>
            You may request access, correction, opt-out, or deletion of your data at any time by emailing{' '}
            <a href="mailto:amber@aimhighai.io" className="text-[#EF4444] underline">
              amber@aimhighai.io
            </a>{' '}
            or reviewing our full public policy at{' '}
            <a href="/privacy" className="text-[#EF4444] underline">
              www.aimhighai.io/privacy
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  )
}

export function TermsConditions() {
  return (
    <div className="max-w-3xl mx-auto py-12 px-6 bg-[#07080A] text-zinc-300">
      <div className="flex items-center gap-3 mb-8 text-[#EF4444]">
        <Scale className="w-8 h-8" />
        <h1 className="text-3xl font-bold text-white tracking-tight">Terms &amp; Conditions</h1>
      </div>

      <div className="space-y-6 text-sm leading-relaxed">
        <section>
          <h2 className="text-lg font-semibold text-white mb-2">1. Service Usage</h2>
          <p>
            AImHighAI.io provides lead discovery, gap scoring, offer matching, approval-gated outreach, and Stripe invoicing tools for local-service agencies and businesses. You are responsible for the legality of the markets and leads you contact.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">2. Billing &amp; Cancellation</h2>
          <p>
            Revenue metrics displayed in your dashboard reflect Stripe invoice statuses. One-time setup fees are billed via Stripe invoice; monthly plans renew each period until cancelled. You can cancel anytime via <strong>Settings &rarr; Manage Billing</strong> (Stripe Customer Portal) or by emailing{' '}
            <a href="mailto:amber@aimhighai.io" className="text-[#EF4444] underline">
              amber@aimhighai.io
            </a>
            . Cancellation stops future renewals and takes effect at the end of the current period.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">3. Compliance</h2>
          <p>
            Users must review drafted outreach before sending and comply with all applicable anti-spam, privacy, and local marketing regulations. AImHighAI.io is not liable for misuse of outreach sequences.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-2">4. Asset Ownership &amp; Contact</h2>
          <p>
            Generated audits and preview pages remain under your management inside your workspace. Full terms are published at{' '}
            <a href="/terms" className="text-[#EF4444] underline">
              www.aimhighai.io/terms
            </a>
            , and questions can be sent to{' '}
            <a href="mailto:amber@aimhighai.io" className="text-[#EF4444] underline">
              amber@aimhighai.io
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  )
}
