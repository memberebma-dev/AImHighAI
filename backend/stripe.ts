import Stripe from 'stripe';
import { Hono } from 'hono';
import { serverDb } from "./lib/db.js";
import { createAndFinalizeInvoice } from './lib/stripeInvoice.js';
import { trackAffiliateConversion } from './routes/affiliates.js';
import { requireUserId, requireUser, optionalUserId, isOwnerEmail, requireOwner } from './lib/auth.js';
import { isOfferId, offerCheckoutParams } from './lib/offers.js';
import { getTierEntitlements } from '../shared/tiers.js';
import { sendEmail, SITE_URL } from './lib/email.js';

const stripeApp = new Hono<{ Bindings: Record<string, string> }>();

const getStripe = (env: Record<string, string>) =>
  new Stripe(env.STRIPE_SECRET_KEY);

async function upsertSubscriber(
  blink: ReturnType<typeof serverDb>,
  data: {
    userId: string;
    email: string;
    stripeCustomerId: string;
    stripeSubscriptionId: string;
    offerId?: string | null;
    status: string;
  }
) {
  const email = (data.email || '').trim().toLowerCase();
  if (data.stripeSubscriptionId) {
    const existing = await blink.db.subscribers.list({
      where: { stripeSubscriptionId: data.stripeSubscriptionId },
      limit: 1,
    }) as any[];
    if (existing[0]) {
      const patch: Record<string, unknown> = {
        status: data.status,
        email: email || existing[0].email,
        stripeCustomerId: data.stripeCustomerId || existing[0].stripeCustomerId,
      };
      if (data.userId && !existing[0].userId) patch.userId = data.userId;
      if (data.offerId) patch.offerId = data.offerId;
      return blink.db.subscribers.update(existing[0].id, patch);
    }
  }
  return blink.db.subscribers.create({
    id: crypto.randomUUID(),
    userId: data.userId,
    email,
    stripeCustomerId: data.stripeCustomerId,
    stripeSubscriptionId: data.stripeSubscriptionId,
    offerId: data.offerId || null,
    status: data.status,
  });
}

/** Resolves a verified user's active tier entitlements (and links an unclaimed email row if present). */
export async function resolveUserEntitlements(
  env: Record<string, string>,
  user: { id: string; email: string }
) {
  if (isOwnerEmail(user.email)) {
    return { ...getTierEntitlements(null, { isOwner: true }), isOwner: true, offerId: null as string | null, status: 'active' };
  }
  const blink = serverDb(env);
  const rows = await blink.db.subscribers.list({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, limit: 10 }) as any[];
  let active = rows.find(r => r.status === 'active' || r.status === 'trialing') || rows[0];
  const normEmail = (user.email || '').trim().toLowerCase();
  if (!active && normEmail) {
    const byEmail = await blink.db.subscribers.list({ where: { email: normEmail }, orderBy: { createdAt: 'desc' }, limit: 10 }) as any[];
    const unclaimed = byEmail.find(r => !r.userId && (r.status === 'active' || r.status === 'trialing'));
    if (unclaimed) {
      active = await blink.db.subscribers.update(unclaimed.id, { userId: user.id });
    }
  }
  return {
    ...getTierEntitlements(active?.offerId, { status: active?.status }),
    isOwner: false,
    offerId: (active?.offerId as string | null) || null,
    status: (active?.status as string) || 'none',
  };
}

// Dedicated status check — separate from /products-with-prices, which depends
// on the account actually having Products configured AND the key having
// Products-read scope. balance.retrieve() only needs basic read access, which
// every valid secret/restricted key has, so this distinguishes "key missing"
// from "key set but invalid/insufficient permissions" from "genuinely connected."
// Global platform config, not tenant data — intentionally left unauthenticated.
stripeApp.get('/status', async (c) => {
  const env = c.env as Record<string, string>;
  const configured = !!env.STRIPE_SECRET_KEY;
  if (!configured) return c.json({ configured: false, verified: false, error: 'STRIPE_SECRET_KEY is not set on the backend.' });
  try {
    const stripe = getStripe(env);
    const balance = await stripe.balance.retrieve();
    return c.json({ configured: true, verified: true, livemode: balance.livemode });
  } catch (error: any) {
    return c.json({ configured: true, verified: false, error: error.message });
  }
});

// Public plan listing — intentionally unauthenticated, meant to be visible on a
// pricing page even to logged-out visitors.
stripeApp.get('/products-with-prices', async (c) => {
  try {
    const stripe = getStripe(c.env as Record<string, string>);
    const products = await stripe.products.list({ active: true });
    const prices = await stripe.prices.list({ active: true, limit: 100 });
    const productsWithPrices = products.data.map((product) => ({
      ...product,
      prices: prices.data.filter((p) => p.product === product.id),
    }));
    return c.json(productsWithPrices);
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

// Owner-only: creates a Stripe customer for AImHighAI's own ad-hoc invoicing/payment-link
// flow (Billing page "Request Custom Invoice"/"Generate Payment Link"), not a tenant's lead.
stripeApp.post('/create-customer', async (c) => {
  const env = c.env as Record<string, string>;
  try {
    await requireOwner(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 403);
  }
  try {
    const stripe = getStripe(env);
    const { email, name } = await c.req.json();
    const customer = await stripe.customers.create({ email, name });
    return c.json({ customerId: customer.id });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

stripeApp.post('/create-subscription', async (c) => {
  const env = c.env as Record<string, string>;
  try {
    await requireUserId(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  try {
    const stripe = getStripe(env);
    const { customerId, priceId } = await c.req.json();
    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: 'default_incomplete',
      expand: ['latest_invoice.payment_intent'],
    });
    const inv = subscription.latest_invoice as Stripe.Invoice;
    return c.json({ subscriptionId: subscription.id, clientSecret: (inv.payment_intent as any)?.client_secret });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

// Hosted Stripe Checkout — the real, working way to collect payment (redirect, no card
// element needed). Any authenticated user can subscribe to AImHighAI itself; the
// verified userId is stamped into the session metadata so the webhook can tie the
// resulting subscriber record back to the right tenant account.
stripeApp.post('/create-checkout-session', async (c) => {
  const env = c.env as Record<string, string>;
  let userId: string;
  try {
    userId = await requireUserId(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  try {
    const stripe = getStripe(env);
    const { priceId, mode, customerEmail, successUrl, cancelUrl } = await c.req.json();
    const session = await stripe.checkout.sessions.create({
      mode: mode === 'payment' ? 'payment' : 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: customerEmail || undefined,
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: { userId },
      subscription_data: mode === 'payment' ? undefined : { metadata: { userId } },
    });
    return c.json({ url: session.url });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

// Public: a visitor (logged-out or signed-in) buys an offer from Landing or Free Audit.
// Only an offer id comes from the browser; price and product come from OFFERS on the server.
stripeApp.post('/offer-checkout', async (c) => {
  const env = c.env as Record<string, string>;
  if (!env.STRIPE_SECRET_KEY) return c.json({ error: 'Checkout is not available right now.' }, 503);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Bad request.' }, 400); }
  if (!isOfferId(body?.offerId)) return c.json({ error: 'Unknown plan.' }, 400);
  try {
    const stripe = getStripe(env);
    const userId = await optionalUserId(env, c.req.header('Authorization') || null);
    const params = offerCheckoutParams(body.offerId, {
      siteUrl: (env.PUBLIC_APP_URL || SITE_URL).replace(/\/$/, ''),
      business: typeof body.business === 'string' ? body.business : '',
      email: typeof body.email === 'string' ? body.email : '',
      source: body.source === 'landing' ? 'landing' : 'free-audit',
      userId,
    });
    const session = await stripe.checkout.sessions.create(params as Stripe.Checkout.SessionCreateParams);
    return c.json({ url: session.url });
  } catch (error: any) {
    console.error('offer-checkout failed:', error?.message);
    return c.json({ error: 'Checkout is not available right now.' }, 502);
  }
});

// Authenticated: reconcile a completed Stripe Checkout session on /dashboard so a buyer
// who checked out before signing in unlocks their purchased tier immediately.
stripeApp.post('/claim-checkout', async (c) => {
  const env = c.env as Record<string, string>;
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  if (!env.STRIPE_SECRET_KEY) return c.json({ error: 'Stripe is not configured.' }, 503);
  const body = await c.req.json().catch(() => ({} as any));
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
  if (!sessionId.startsWith('cs_')) return c.json({ error: 'Invalid checkout session.' }, 400);

  try {
    const stripe = getStripe(env);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
      return c.json({ error: 'Checkout session is not paid yet.' }, 400);
    }
    if (session.metadata?.userId && session.metadata.userId !== user.id) {
      return c.json({ error: 'This checkout session belongs to another account.' }, 403);
    }
    const blink = serverDb(env);
    const stripeSubscriptionId = String(session.subscription || '');
    if (stripeSubscriptionId) {
      const existing = await blink.db.subscribers.list({ where: { stripeSubscriptionId }, limit: 1 }) as any[];
      if (existing[0]?.userId && existing[0].userId !== user.id) {
        return c.json({ error: 'This subscription is already linked to another account.' }, 403);
      }
    }
    const offerId = isOfferId(session.metadata?.offerId) ? session.metadata!.offerId : null;
    await upsertSubscriber(blink, {
      userId: user.id,
      email: session.customer_details?.email || session.customer_email || user.email,
      stripeCustomerId: String(session.customer || ''),
      stripeSubscriptionId,
      offerId,
      status: 'active',
    });
    return c.json({ claimed: true, ...getTierEntitlements(offerId, { status: 'active' }), offerId, status: 'active' });
  } catch (error: any) {
    console.error('claim-checkout failed:', error?.message);
    return c.json({ error: error?.message || 'Could not verify checkout session.' }, 400);
  }
});

// Authenticated: returns only the calling user's own tier entitlements (never other tenants').
stripeApp.get('/entitlements', async (c) => {
  const env = c.env as Record<string, string>;
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 401);
  }
  try {
    return c.json(await resolveUserEntitlements(env, user));
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

// Owner-only: AImHighAI's own ad-hoc payment link, not a tenant's lead invoice.
stripeApp.post('/create-payment-link', async (c) => {
  const env = c.env as Record<string, string>;
  try {
    await requireOwner(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 403);
  }
  try {
    const stripe = getStripe(env);
    const { amount, description } = await c.req.json();
    const paymentLink = await stripe.paymentLinks.create({
      line_items: [{ price_data: { currency: 'usd', product_data: { name: description }, unit_amount: amount }, quantity: 1 }],
    });
    return c.json({ paymentLinkUrl: paymentLink.url });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

// Owner-only: AImHighAI's own ad-hoc invoice, not a tenant's lead invoice (those go
// through the Invoicing agent in orchestrator.ts, scoped to that tenant already).
stripeApp.post('/create-one-off-invoice', async (c) => {
  const env = c.env as Record<string, string>;
  let ownerId: string;
  try {
    ownerId = await requireOwner(env, c.req.header('Authorization') || null);
  } catch (e: any) {
    return c.json({ error: e.message }, 403);
  }
  try {
    const stripe = getStripe(env);
    const { customerId, amount, description, leadId } = await c.req.json();
    const invoice = await createAndFinalizeInvoice(stripe, { customerId, amountCents: amount, description });

    // Persist locally so ad-hoc invoices show up on the Invoices page, get picked
    // up by /reminders/run, and get marked paid by the Stripe webhook — otherwise
    // they only exist in Stripe and are invisible to the rest of the app.
    try {
      const blink = serverDb(env);
      await blink.db.invoices.create({
        id: crypto.randomUUID(),
        userId: ownerId,
        leadId: leadId || '',
        amount: amount / 100,
        status: 'open',
        stripeInvoiceId: invoice.id,
      });
    } catch (dbErr) {
      console.error('Failed to persist ad-hoc invoice locally:', dbErr);
    }

    return c.json({ invoiceId: invoice.id, hostedInvoiceUrl: invoice.hosted_invoice_url });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

stripeApp.post('/webhook', async (c) => {
  const env = c.env as Record<string, string>;
  const stripe = getStripe(env);
  const sig = c.req.header('stripe-signature');
  const body = await c.req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig!, env.STRIPE_WEBHOOK_SECRET);
  } catch (err: any) {
    return c.json({ error: `Webhook Error: ${err.message}` }, 400);
  }

  try {
    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') {
      const stripeInvoice = event.data.object as Stripe.Invoice;
      const blink = serverDb(env);
      const matches = await blink.db.invoices.list({ where: { stripeInvoiceId: stripeInvoice.id }, limit: 1 }) as any[];
      const localInvoice = matches[0];
      if (localInvoice && localInvoice.status !== 'paid') {
        await blink.db.invoices.update(localInvoice.id, { status: 'paid' });
        if (localInvoice.leadId) {
          await blink.db.leads.update(localInvoice.leadId, { status: 'client' });

          // Credit the referring affiliate, if this lead was tagged with one.
          const leadMatches = await blink.db.leads.list({ where: { id: localInvoice.leadId }, limit: 1 }) as any[];
          const lead = leadMatches[0];
          if (lead?.referralCode) {
            const result = await trackAffiliateConversion(blink, {
              referralCode: lead.referralCode,
              leadId: localInvoice.leadId,
              invoiceId: localInvoice.id,
              amount: localInvoice.amount,
            });
            if (!result.success) console.error('Affiliate tracking failed:', result.error);
          }
        }
      }
    } else if (event.type === 'checkout.session.completed') {
      // Records that a real Billing-page subscription purchase happened, tied back
      // to the tenant account that initiated checkout via session.metadata.userId
      // (stamped in /create-checkout-session, verified server-side, never trusted
      // from client input directly).
      const session = event.data.object as Stripe.Checkout.Session;
      const offerId = isOfferId(session.metadata?.offerId) ? session.metadata!.offerId : null;
      const source = session.metadata?.source;
      if (source === 'free-audit' || source === 'landing') {
        const who = session.customer_details?.email || session.customer_email || 'unknown email';
        await sendEmail(env, env.OWNER_EMAIL || 'memberebma@gmail.com',
          `New sale: ${session.metadata?.offerId || 'plan'} for ${session.metadata?.business || who}`,
          `<p>A ${source} customer just paid.</p><p>Plan: <b>${session.metadata?.offerId || ''}</b><br>Business: ${(session.metadata?.business || '').replace(/[<>&]/g, '')}<br>Email: ${who.replace(/[<>&]/g, '')}<br>Amount: $${((session.amount_total || 0) / 100).toFixed(2)}</p><p>Stripe customer: ${session.customer || ''}</p>`);
        const blink = serverDb(env);
        await upsertSubscriber(blink, {
          userId: session.metadata?.userId || '',
          email: session.customer_details?.email || session.customer_email || '',
          stripeCustomerId: String(session.customer || ''),
          stripeSubscriptionId: String(session.subscription || ''),
          offerId,
          status: 'active',
        });
      } else if (session.mode === 'subscription') {
        const blink = serverDb(env);
        await upsertSubscriber(blink, {
          userId: session.metadata?.userId || '',
          email: session.customer_details?.email || session.customer_email || '',
          stripeCustomerId: String(session.customer || ''),
          stripeSubscriptionId: String(session.subscription || ''),
          offerId,
          status: 'active',
        });
      }
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as Stripe.Subscription;
      const blink = serverDb(env);
      const matches = await blink.db.subscribers.list({ where: { stripeSubscriptionId: subscription.id }, limit: 1 }) as any[];
      if (matches[0]) {
        await blink.db.subscribers.update(matches[0].id, { status: event.type === 'customer.subscription.deleted' ? 'canceled' : subscription.status });
      }
    } else if (event.type === 'invoice.voided' || event.type === 'invoice.marked_uncollectible') {
      const stripeInvoice = event.data.object as Stripe.Invoice;
      const blink = serverDb(env);
      const matches = await blink.db.invoices.list({ where: { stripeInvoiceId: stripeInvoice.id }, limit: 1 }) as any[];
      const localInvoice = matches[0];
      if (localInvoice) {
        await blink.db.invoices.update(localInvoice.id, { status: event.type === 'invoice.voided' ? 'void' : 'uncollectible' });
      }
    }
    console.log(`Stripe event handled: ${event.type}`);
    return c.json({ received: true });
  } catch (err: any) {
    console.error('Webhook processing error:', err);
    return c.json({ received: true, processingError: err.message });
  }
});

export default stripeApp;
