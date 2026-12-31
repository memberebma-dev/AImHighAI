import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import { CheckIcon, Loader2, DollarSign, Users, Receipt } from "lucide-react";
import { toast } from 'sonner';
import { useBlinkAuth } from '@/lib/auth-context';
import { BACKEND_URL, authedFetch } from '@/lib/api';
import { useSubscribers, usePipelineStats, useInvoices } from '@/store/pipeline-store';

type OfferId = 'site_build' | 'review_growth' | 'missed_call' | 'local_seo';

interface OfferPlan {
  id: OfferId;
  name: string;
  setupPrice: number;
  monthlyPrice: number;
  featured?: boolean;
  description: string;
  highlights: string[];
}

// Mirrors backend/lib/offers.ts (single source of truth; prices are always enforced server-side).
const OFFER_LADDER: OfferPlan[] = [
  {
    id: 'site_build',
    name: 'Website build + monthly care',
    setupPrice: 497,
    monthlyPrice: 49,
    description: 'A professional website built in 7 days, plus hosting and updates every month.',
    highlights: [
      'Custom mobile-first website built in 7 days',
      'Hosting, maintenance & ongoing updates',
      'Pipeline access (Discovery, Scoring, Assets, Invoicing & Analytics)',
    ],
  },
  {
    id: 'review_growth',
    name: 'Review growth plan',
    setupPrice: 0,
    monthlyPrice: 197,
    featured: true,
    description: 'An automatic review-request system that turns happy customers into new Google reviews every month.',
    highlights: [
      'Automated text & email review requests',
      'Full pipeline + Automated Outreach & Smart Follow-up',
      'Real-time Analytics dashboard',
    ],
  },
  {
    id: 'missed_call',
    name: 'Missed-call text-back',
    setupPrice: 0,
    monthlyPrice: 197,
    description: "Instant text-back to every missed call, so after-hours callers don't move on to the next competitor.",
    highlights: [
      'Instant 24/7 missed-call text-back',
      'Full pipeline + Automated Outreach & Smart Follow-up',
      'Real-time Analytics dashboard',
    ],
  },
  {
    id: 'local_seo',
    name: 'Google profile & local SEO management',
    setupPrice: 0,
    monthlyPrice: 497,
    description: 'Monthly Google Business Profile and local SEO management to keep you at the top of the map.',
    highlights: [
      'Monthly Google Business Profile & local SEO management',
      'Full pipeline + Automated Outreach & Smart Follow-up',
      'Priority ranking & real-time Analytics reporting',
    ],
  },
];

const BillingPage: React.FC = () => {
  const { user } = useBlinkAuth();
  const { data: subscribers } = useSubscribers();
  const activeSubscribers = subscribers?.filter(s => s.status === 'active') || [];
  const { data: stats } = usePipelineStats();
  const { data: invoices } = useInvoices();
  const recentPaidInvoices = (invoices || []).filter(i => i.status === 'paid').slice(0, 5);
  const [checkingOutOfferId, setCheckingOutOfferId] = useState<OfferId | null>(null);
  const [customAction, setCustomAction] = useState<'invoice' | 'link' | null>(null);
  const [customForm, setCustomForm] = useState({ description: '', amount: '' });
  const [isSubmittingCustom, setIsSubmittingCustom] = useState(false);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const handleSubscribe = async (offerId: OfferId) => {
    setCheckingOutOfferId(offerId);
    try {
      const res = await authedFetch(`${BACKEND_URL}/stripe/offer-checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId,
          email: user?.email || '',
          source: 'landing',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Failed to start checkout');
      window.location.href = data.url;
    } catch (e: any) {
      toast.error(`Checkout failed: ${e.message}`);
      setCheckingOutOfferId(null);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') === 'success' || params.get('paid') === '1') {
      toast.success('Subscription active! Welcome aboard.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('checkout') === 'cancelled' || params.get('canceled') === '1') {
      toast.info('Checkout cancelled.');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleCustomSubmit = async () => {
    const amountCents = Math.round(Number(customForm.amount) * 100);
    if (!customForm.description || !amountCents || amountCents <= 0) {
      toast.error('Enter a description and a valid amount');
      return;
    }
    setIsSubmittingCustom(true);
    try {
      if (customAction === 'invoice') {
        if (!user?.email) throw new Error('No authenticated email on file');
        const customerRes = await authedFetch(`${BACKEND_URL}/stripe/create-customer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, name: user.email }),
        });
        const customerData = await customerRes.json();
        if (!customerRes.ok) throw new Error(customerData.error || 'Failed to create customer');

        const invoiceRes = await authedFetch(`${BACKEND_URL}/stripe/create-one-off-invoice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customerId: customerData.customerId, amount: amountCents, description: customForm.description }),
        });
        const invoiceData = await invoiceRes.json();
        if (!invoiceRes.ok) throw new Error(invoiceData.error || 'Failed to create invoice');
        setResultUrl(invoiceData.hostedInvoiceUrl);
        toast.success('Invoice created and finalized in Stripe');
      } else {
        const linkRes = await authedFetch(`${BACKEND_URL}/stripe/create-payment-link`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: amountCents, description: customForm.description }),
        });
        const linkData = await linkRes.json();
        if (!linkRes.ok) throw new Error(linkData.error || 'Failed to create payment link');
        setResultUrl(linkData.paymentLinkUrl);
        toast.success('Payment link created');
      }
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setIsSubmittingCustom(false);
    }
  };

  const closeCustomDialog = () => {
    setCustomAction(null);
    setCustomForm({ description: '', amount: '' });
    setResultUrl(null);
  };

  return (
    <div className="container mx-auto px-4 py-12 bg-gray-950 text-white min-h-screen">
      <h1 className="text-5xl font-extrabold text-center mb-6 bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-500">
        Billing &amp; Revenue
      </h1>
      <p className="text-xl text-center text-gray-400 mb-10 max-w-3xl mx-auto">
        Real revenue, subscribers, and plans — backed by Stripe.
      </p>

      {/* Revenue Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12 max-w-4xl mx-auto">
        <div className="p-6 rounded-xl bg-gray-800 border border-gray-700 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Total Revenue</p>
            <p className="text-2xl font-bold text-white mt-1">${(stats?.passiveRevenue || 0).toLocaleString()}</p>
          </div>
          <div className="p-3 rounded-full bg-emerald-500/10 text-emerald-500"><DollarSign className="w-5 h-5" /></div>
        </div>
        <div className="p-6 rounded-xl bg-gray-800 border border-gray-700 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Active Subscribers</p>
            <p className="text-2xl font-bold text-white mt-1">{activeSubscribers.length}</p>
          </div>
          <div className="p-3 rounded-full bg-blue-500/10 text-blue-500"><Users className="w-5 h-5" /></div>
        </div>
        <div className="p-6 rounded-xl bg-gray-800 border border-gray-700 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Paid Invoices</p>
            <p className="text-2xl font-bold text-white mt-1">{(invoices || []).filter(i => i.status === 'paid').length}</p>
          </div>
          <div className="p-3 rounded-full bg-purple-500/10 text-purple-500"><Receipt className="w-5 h-5" /></div>
        </div>
      </div>

      {recentPaidInvoices.length > 0 && (
        <div className="max-w-4xl mx-auto mb-12">
          <h2 className="text-lg font-semibold text-white mb-3">Recent Paid Invoices</h2>
          <div className="rounded-xl border border-gray-700 bg-gray-800 overflow-hidden divide-y divide-gray-700">
            {recentPaidInvoices.map(inv => (
              <div key={inv.id} className="flex items-center justify-between px-5 py-3">
                <span className="text-sm text-gray-300 font-mono truncate">{inv.stripeInvoiceId || inv.id}</span>
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-400">{new Date(inv.createdAt).toLocaleDateString()}</span>
                  <span className="text-sm font-semibold text-emerald-400">${Number(inv.amount).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSubscribers.length > 0 && (
        <div className="max-w-4xl mx-auto mb-12">
          <h2 className="text-lg font-semibold text-white mb-3">Active Subscribers</h2>
          <div className="rounded-xl border border-gray-700 bg-gray-800 overflow-hidden divide-y divide-gray-700">
            {activeSubscribers.map(s => (
              <div key={s.id} className="flex items-center justify-between px-5 py-3 gap-4">
                <span className="text-sm text-gray-300 truncate">{s.email || 'Unknown'}</span>
                <div className="flex items-center gap-3">
                  {s.offerId && (
                    <span className="text-xs px-2 py-0.5 rounded bg-teal-500/10 text-teal-400 border border-teal-500/20 font-mono">
                      {s.offerId}
                    </span>
                  )}
                  <span className="text-xs text-gray-500 font-mono">{s.stripeSubscriptionId}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <h2 className="text-3xl font-bold text-center mb-2">Plans</h2>
      <p className="text-gray-400 text-center mb-8">Canonical 4-plan Offer Ladder — server-verified pricing via Stripe Checkout.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
        {OFFER_LADDER.map((plan) => (
          <Card
            key={plan.id}
            className={`flex flex-col justify-between border-2 ${plan.featured ? 'border-teal-500 shadow-lg shadow-teal-500/20' : 'border-gray-700'} hover:border-teal-400 transition-all duration-300 bg-gray-800 rounded-xl p-5`}
          >
            <CardHeader className="pb-3 px-1">
              {plan.featured && (
                <span className="self-start text-xs font-bold uppercase tracking-wider text-teal-400 mb-2">
                  Most Popular
                </span>
              )}
              <CardTitle className="text-xl font-bold text-white leading-snug">
                {plan.name}
              </CardTitle>
              <CardDescription className="text-gray-400 text-sm leading-relaxed mt-1">
                {plan.description}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-grow flex flex-col justify-between py-4 px-1">
              <div>
                <div className="mb-4">
                  {plan.setupPrice > 0 ? (
                    <>
                      <p className="text-4xl font-extrabold text-white">
                        ${plan.setupPrice.toLocaleString()}
                        <span className="text-base text-gray-400 font-medium"> setup</span>
                      </p>
                      <p className="text-sm text-teal-400 font-semibold mt-1">
                        + ${plan.monthlyPrice.toLocaleString()}/mo care
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-4xl font-extrabold text-white">
                        ${plan.monthlyPrice.toLocaleString()}
                        <span className="text-base text-gray-400 font-medium">/mo</span>
                      </p>
                      <p className="text-sm text-gray-500 mt-1">No setup fee</p>
                    </>
                  )}
                </div>

                <ul className="space-y-2.5 text-sm text-gray-300 text-left">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckIcon className="text-teal-400 mt-0.5 flex-shrink-0" size={16} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                onClick={() => handleSubscribe(plan.id)}
                className={`w-full mt-6 py-3 text-sm font-semibold rounded-lg transition-all duration-300 ${plan.featured ? 'bg-teal-500 hover:bg-teal-400 text-slate-950' : 'bg-teal-600 hover:bg-teal-500 text-white'}`}
                disabled={checkingOutOfferId !== null}
              >
                {checkingOutOfferId === plan.id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Opening Checkout…
                  </>
                ) : (
                  `Start ${plan.name}`
                )}
              </Button>
            </CardContent>
            <CardFooter className="text-xs text-gray-500 pt-2 px-1">
              Cancel anytime via Billing Portal.
            </CardFooter>
          </Card>
        ))}
      </div>

      <div className="mt-20 text-center p-8 bg-gray-800 rounded-xl shadow-lg max-w-4xl mx-auto">
        <h2 className="text-4xl font-bold mb-4 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500">Beyond Subscriptions: Custom Projects</h2>
        <p className="text-lg text-gray-300 mb-6 max-w-2xl mx-auto">
          For one-off custom client projects or done-for-you agency services, we offer flexible invoicing and payment links.
        </p>
        <div className="flex justify-center space-x-4">
          <Button
            size="lg"
            className="bg-purple-600 hover:bg-purple-700 text-white font-semibold py-3 px-8 rounded-lg transition-all duration-300"
            onClick={() => setCustomAction('invoice')}
          >
            Request Custom Invoice
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="border-purple-500 text-purple-400 hover:bg-purple-900 hover:text-white font-semibold py-3 px-8 rounded-lg transition-all duration-300"
            onClick={() => setCustomAction('link')}
          >
            Generate Payment Link
          </Button>
        </div>
      </div>

      <Dialog open={customAction !== null} onOpenChange={(open) => !open && closeCustomDialog()}>
        <DialogContent className="bg-slate-900 border-slate-800 text-slate-200">
          <DialogHeader>
            <DialogTitle className="text-white italic">
              {customAction === 'invoice' ? 'Request Custom Invoice' : 'Generate Payment Link'}
            </DialogTitle>
          </DialogHeader>
          {resultUrl ? (
            <div className="py-4 space-y-4">
              <p className="text-sm text-slate-400">Live Stripe link ready:</p>
              <a href={resultUrl} target="_blank" rel="noreferrer" className="block break-all text-teal-400 text-sm underline">{resultUrl}</a>
            </div>
          ) : (
            <div className="space-y-4 py-4">
              <div>
                <label className="text-xs font-medium text-slate-400 mb-1.5 block">Description</label>
                <input value={customForm.description} onChange={e => setCustomForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="e.g. Custom landing page build"
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-teal-500" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-400 mb-1.5 block">Amount (USD)</label>
                <input value={customForm.amount} onChange={e => setCustomForm(f => ({ ...f, amount: e.target.value }))}
                  type="number" min="1" step="0.01" placeholder="4997"
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-teal-500" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" className="text-slate-400" onClick={closeCustomDialog}>Close</Button>
            {!resultUrl && (
              <Button className="bg-teal-600 hover:bg-teal-500" onClick={handleCustomSubmit} disabled={isSubmittingCustom}>
                {isSubmittingCustom ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Create
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default BillingPage;
