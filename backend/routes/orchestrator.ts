import Stripe from "stripe";
import { serverDb } from "../lib/db.js";
import { generateAIContent, generateStructuredContent } from "../lib/ai.js";
import { getSiteUrl, sendEmail, buildOutreachEmail, escapeHtml } from "../lib/email.js";
import { discoverLeadsFromMaps, discoverLeadsViaAI, scoreLeadFromPresence } from "../lib/maps.js";
import { matchOffer, firstYearValue } from "../lib/offers.js";
import { discoverIntentLeads } from "../lib/intentDiscovery.js";
import { findOrCreateCustomer, createAndFinalizeInvoice, createRetainerSubscription } from "../lib/stripeInvoice.js";
import { getBackendUrl } from "../lib/config.js";
import { BATCH_LIMIT, DEFAULT_DISCOUNT_PCT, MAX_COMPETITORS, cityFromAddress, pickCompetitors, repurposedOffer, buildNoHardFeelingsEmail } from "../lib/repurpose.js";

export async function runOrchestration(
  env: Record<string, string>,
  userId: string,
  body: { runId: string; agentName: string; leadId?: string; niche?: string; location?: string; amount?: number; threshold?: number; discountPct?: number },
  opts?: { canUseOutreach?: boolean }
) {
  const blink = serverDb(env);
  const mapsKey = env.GOOGLE_MAPS_API_KEY || "";
  const stripeKey = env.STRIPE_SECRET_KEY || "";
  const hasEmailProvider = !!(env.SENDGRID_API_KEY || env.RESEND_API_KEY);
  const { runId, agentName, leadId } = body;
  const growthPackagePrice = Number(body.amount) > 0 ? Number(body.amount) : 4997;
  const leadScoreThreshold = Number.isFinite(body.threshold) ? Number(body.threshold) : 60;

  const updateRun = async (status: string, progress: number, logs: string) => {
    try { await blink.db.agentRuns.update(runId, { status, progressPercent: progress, logsText: logs, finishedAt: status === "success" || status === "failed" ? new Date().toISOString() : null }); } catch (e) { console.error("updateRun:", e); }
  };

  // Every lead/lookup below is scoped to `where: { userId, ... }` and every create
  // stamps `userId` — this is the tenant boundary. Without it, one account's agent
  // run could read or mutate another account's pipeline data.
  try {
    // ─── Lead Discovery (Google Maps → AI fallback) ───────────────────────────
    if (agentName === "Lead Discovery") {
      const niche = body.niche || "plumber";
      const location = body.location || "Southern California";
      await updateRun("running", 10, `Searching for "${niche}" in "${location}"...`);
      const excludeNames = await fetchExistingCompanyNames(blink, userId);
      let { places, diagnostic } = await discoverLeadsFromMaps(env, niche, location, 10, excludeNames);
      let source = "Google Maps API";
      if (places.length === 0) {
        await updateRun("running", 20, `${diagnostic} Falling back to AI discovery for "${niche}" in "${location}"...`);
        const aiResult = await discoverLeadsViaAI(env, niche, location, 10, excludeNames);
        places = aiResult.places;
        diagnostic = aiResult.diagnostic;
        source = "AI Discovery";
      }
      if (places.length === 0) { await updateRun("failed", 0, diagnostic || `Could not find leads for "${niche}" in "${location}". Try a broader niche or location.`); return; }
      await updateRun("running", 50, `Found ${places.length} new businesses via ${source}. Scoring...`);
      let created = 0;
      for (const place of places) {
        const { overallScore } = scoreLeadFromPresence(place);
        const dataSource = source === "Google Maps API" ? "google_maps" : "ai_estimated";
        await blink.db.leads.create({ id: crypto.randomUUID(), userId, companyName: place.companyName, website: place.website || "", phone: place.phone || "", contactEmail: "", contactName: "", source, dataSource, niche, location: place.address || location, status: "new", leadScore: overallScore, consentObtained: 0, ...placeSignals(place) });
        created++;
      }
      await updateRun("success", 100, `${source}: ${created} new lead(s) added. Query: "${niche}" in "${location}".`);
      return;
    }

    // ─── Intent Discovery (warm, real purchase-intent leads from public posts) ─
    if (agentName === "Intent Discovery") {
      const niche = body.niche || "plumber";
      if (!env.TAVILY_API_KEY && !env.EXA_API_KEY) {
        await updateRun("failed", 0, "add TAVILY_API_KEY to enable Intent Discovery (EXA_API_KEY also accepted as an alternative).");
        return;
      }
      await updateRun("running", 10, `Deriving intent search phrases for "${niche}"...`);
      const existingUrls = await fetchExistingIntentUrls(blink, userId);
      const { candidates, diagnostic } = await discoverIntentLeads(env, niche, existingUrls, (msg) => {
        updateRun("running", 40, msg).catch(() => {});
      });
      if (candidates.length === 0) {
        await updateRun("failed", 0, diagnostic || `No qualifying purchase-intent posts found for "${niche}".`);
        return;
      }
      await updateRun("running", 80, `Found ${candidates.length} real purchase-intent post(s). Creating leads...`);
      let created = 0;
      for (const c of candidates) {
        await blink.db.leads.create({
          id: crypto.randomUUID(), userId, companyName: c.companyName, website: "", phone: "", contactEmail: "", contactName: "",
          source: "Intent Discovery", dataSource: "intent", niche, location: "", status: "new",
          leadScore: c.intentScore, consentObtained: 0,
          intentUrl: c.intentUrl, intentContext: c.intentContext, intentScore: c.intentScore,
        });
        created++;
      }
      await updateRun("success", 100, `Intent Discovery: ${created} warm lead(s) added from real public posts for "${niche}".`);
      return;
    }

    // ─── Scoring (real web presence analysis) ─────────────────────────────────
    if (agentName === "Scoring") {
      if (leadId) {
        await updateRun("running", 30, "Fetching lead data for real scoring...");
        const leads = await blink.db.leads.list({ where: { id: leadId, userId }, limit: 1 }) as any[];
        const lead = leads[0]; if (!lead) throw new Error("Lead not found");
        await scoreLead(blink, userId, lead, growthPackagePrice);
        await updateRun("success", 100, `Scored ${lead.companyName}.`);
        return;
      }
      // Batch mode: score every newly discovered lead that hasn't been scored yet
      await updateRun("running", 10, "Scanning pipeline for unscored leads...");
      const candidates = await blink.db.leads.list({ where: { userId, status: "new" }, limit: 25 }) as any[];
      if (candidates.length === 0) { await updateRun("success", 100, "No new leads pending scoring."); return; }
      let done = 0;
      for (const lead of candidates) {
        await updateRun("running", 10 + Math.round((done / candidates.length) * 85), `Scoring ${lead.companyName} (${done + 1}/${candidates.length})...`);
        await scoreLead(blink, userId, lead, growthPackagePrice);
        done++;
      }
      await updateRun("success", 100, `Batch complete: scored ${done} lead(s).`);
      return;
    }

    // ─── Asset Generation (real Groq AI) ──────────────────────────────────────
    if (agentName === "Asset Generation") {
      if (leadId) {
        const leads = await blink.db.leads.list({ where: { id: leadId, userId }, limit: 1 }) as any[];
        const lead = leads[0]; if (!lead) throw new Error("Lead not found");
        await updateRun("running", 40, `Generating AI audit for ${lead.companyName}...`);
        await generateAssetsForLead(blink, userId, env, lead);
        await updateRun("success", 100, `AI assets generated for ${lead.companyName}.`);
        return;
      }
      // Batch mode: generate assets for every lead that doesn't have them yet
      await updateRun("running", 10, "Scanning pipeline for leads without generated assets...");
      const candidates = await blink.db.leads.list({ where: { userId, status: "scored" }, limit: 10 }) as any[];
      if (candidates.length === 0) { await updateRun("success", 100, "No scored leads pending asset generation."); return; }
      let done = 0;
      for (const lead of candidates) {
        await updateRun("running", 10 + Math.round((done / candidates.length) * 85), `Generating AI assets for ${lead.companyName} (${done + 1}/${candidates.length})...`);
        await generateAssetsForLead(blink, userId, env, lead);
        done++;
      }
      await updateRun("success", 100, `Batch complete: AI assets generated for ${done} lead(s).`);
      return;
    }

    // ─── Outreach (real SendGrid/Resend email) ────────────────────────────────
    if (agentName === "Outreach") {
      if (leadId) {
        const leads = await blink.db.leads.list({ where: { id: leadId, userId }, limit: 1 }) as any[];
        const lead = leads[0]; if (!lead) throw new Error("Lead not found");
        if (!lead.consentObtained) { await updateRun("failed", 0, `Blocked: ${lead.companyName} has not been verified for outreach yet. Verify the lead on the Leads page first.`); return; }
        await updateRun("running", 40, `Composing AI outreach for ${lead.companyName}...`);
        const emailSent = await runOutreachForLead(blink, userId, env, lead, hasEmailProvider);
        await updateRun("success", 100, `Outreach sent for ${lead.companyName}. Email${emailSent ? " delivered" : lead.contactEmail ? " queued (no email provider key)" : " skipped (no email on file)"}.`);
        return;
      }
      // Batch mode: send to every verified lead that's ready but hasn't been contacted yet
      await updateRun("running", 10, "Scanning pipeline for verified leads ready for outreach...");
      const audited = await blink.db.leads.list({ where: { userId, status: "audited" }, limit: 10 }) as any[];
      const candidates = audited.filter((l: any) => !!l.consentObtained);
      if (candidates.length === 0) { await updateRun("success", 100, "No verified leads pending outreach. Verify a lead on the Leads page first."); return; }
      let done = 0;
      for (const lead of candidates) {
        await updateRun("running", 10 + Math.round((done / candidates.length) * 85), `Sending outreach to ${lead.companyName} (${done + 1}/${candidates.length})...`);
        await runOutreachForLead(blink, userId, env, lead, hasEmailProvider);
        done++;
      }
      await updateRun("success", 100, `Batch complete: outreach sent to ${done} verified lead(s).`);
      return;
    }

    // ─── Qualifying Agent ─────────────────────────────────────────────────────
    if (agentName === "Qualifying") {
      await updateRun("running", 20, "Scanning pipeline for leads ready to advance...");
      const threshold = leadScoreThreshold;
      const outreachLeads = await blink.db.leads.list({ where: { userId, status: "outreach_sent" }, limit: 50 }) as any[];
      let promoted = 0, expired = 0;
      const expiredLeads: any[] = [];
      for (const lead of outreachLeads) {
        const scores = await blink.db.leadScores.list({ where: { leadId: lead.id, userId }, limit: 1 }) as any[];
        const score = scores[0]?.overallScore || lead.leadScore || 0;
        const replyEvents = await blink.db.outreachAnalytics.list({ where: { leadId: lead.id, userId, eventType: "replied" }, limit: 1 }) as any[];
        const daysSince = (Date.now() - new Date(lead.updatedAt || lead.createdAt).getTime()) / 86400000;
        if (replyEvents.length > 0) { await blink.db.leads.update(lead.id, { status: "responded" }); promoted++; }
        // No dead zone: any high-scorer still within the 14-day window qualifies,
        // not just ones scored in the first 7 days. Only past 14 days with no
        // reply and no qualifying score does a lead actually expire.
        else if (score >= threshold && daysSince <= 14) { await blink.db.leads.update(lead.id, { status: "qualified" }); promoted++; }
        else if (daysSince > 14) { await blink.db.leads.update(lead.id, { status: "lost" }); expired++; expiredLeads.push(lead); }
      }
      // Expired leads go straight to the repurposer (capped; the rest wait for
      // the next run or a manual "Repurposing" batch).
      const repurposed: string[] = [];
      for (const lead of expiredLeads.slice(0, BATCH_LIMIT)) {
        repurposed.push(await repurposeLostLead(blink, userId, env, lead, DEFAULT_DISCOUNT_PCT, hasEmailProvider));
      }
      const respondedLeads = await blink.db.leads.list({ where: { userId, status: "responded" }, limit: 50 }) as any[];
      for (const lead of respondedLeads) {
        const scores = await blink.db.leadScores.list({ where: { leadId: lead.id, userId }, limit: 1 }) as any[];
        if ((scores[0]?.overallScore || 0) >= threshold) { await blink.db.leads.update(lead.id, { status: "proposal" }); promoted++; }
      }
      await updateRun("success", 100, `Qualifying complete: ${promoted} advanced, ${expired} expired. Threshold: ${threshold}/100.${repurposed.length ? ` Repurposed: ${repurposed.join(" | ")}` : ""}`);
      return;
    }

    // ─── Invoicing (real Stripe invoice) ───────────────────────────────────────
    if (agentName === "Invoicing") {
      if (!stripeKey) { await updateRun("failed", 0, "STRIPE_SECRET_KEY not configured — cannot create a real invoice."); return; }
      const stripe = new Stripe(stripeKey);

      if (leadId) {
        const leads = await blink.db.leads.list({ where: { id: leadId, userId }, limit: 1 }) as any[];
        const lead = leads[0]; if (!lead) throw new Error("Lead not found");
        const result = await invoiceLead(blink, userId, env, stripe, lead, growthPackagePrice, hasEmailProvider);
        await updateRun(result.ok ? "success" : "failed", result.ok ? 100 : 0, result.message);
        return;
      }
      // Batch mode: invoice every verified, qualified lead that doesn't have an open/paid invoice yet
      await updateRun("running", 10, "Scanning pipeline for qualified leads ready to invoice...");
      const candidates = (await blink.db.leads.list({ where: { userId, status: "qualified" }, limit: 10 }) as any[])
        .filter((l: any) => !!l.consentObtained);
      if (candidates.length === 0) { await updateRun("success", 100, "No verified, qualified leads pending invoicing."); return; }
      let invoiced = 0, skipped = 0;
      for (const lead of candidates) {
        await updateRun("running", 10 + Math.round((invoiced / candidates.length) * 85), `Invoicing ${lead.companyName}...`);
        const result = await invoiceLead(blink, userId, env, stripe, lead, growthPackagePrice, hasEmailProvider);
        if (result.ok) invoiced++; else skipped++;
      }
      await updateRun("success", 100, `Batch complete: ${invoiced} invoice(s) created, ${skipped} skipped.`);
      return;
    }

    // ─── Repurposing ──────────────────────────────────────────────────────────
    // With a leadId: mark that lead lost and repurpose it. Without: repurpose
    // lost leads that haven't been repurposed yet (up to BATCH_LIMIT).
    if (agentName === "Repurposing") {
      const discountPct = Number.isFinite(Number(body.discountPct)) ? Number(body.discountPct) : DEFAULT_DISCOUNT_PCT;
      let targets: any[];
      if (leadId) {
        const leads = await blink.db.leads.list({ where: { id: leadId, userId }, limit: 1 }) as any[];
        if (!leads[0]) throw new Error("Lead not found");
        if (leads[0].repurposedAt) { await updateRun("success", 100, `${leads[0].companyName} was already repurposed.`); return; }
        await blink.db.leads.update(leadId, { status: "lost" });
        targets = [leads[0]];
      } else {
        targets = await blink.db.leads.list({ where: { userId, status: "lost", repurposedAt: null }, limit: BATCH_LIMIT }) as any[];
        if (targets.length === 0) { await updateRun("success", 100, "No lost leads waiting to be repurposed."); return; }
      }
      const summaries: string[] = [];
      for (let i = 0; i < targets.length; i++) {
        await updateRun("running", 5 + Math.round((i / targets.length) * 90), `Repurposing ${targets[i].companyName}: finding competitors...`);
        summaries.push(await repurposeLostLead(blink, userId, env, targets[i], discountPct, hasEmailProvider));
      }
      await updateRun("success", 100, summaries.join(" | "));
      return;
    }

    // ─── Full Pipeline ────────────────────────────────────────────────────────
    if (agentName === "Full Pipeline" || agentName === "Coordinator") {
      const niche = body.niche || "plumber";
      const location = body.location || "Southern California";
      await runFullPipeline(blink, userId, updateRun, env, mapsKey, niche, location, growthPackagePrice, hasEmailProvider, opts?.canUseOutreach ?? true);
      return;
    }

    await updateRun("success", 100, `${agentName} executed.`);
  } catch (error: any) {
    console.error("Orchestration error:", error);
    try { const b2 = serverDb(env); await b2.db.agentRuns.update(runId, { status: "failed", progressPercent: 0, logsText: `Error: ${error.message}`, finishedAt: new Date().toISOString() }); } catch {}
  }
}

/** Maps signals and the matched offer, stored on the lead so scoring/outreach/billing can use them later. */
function placeSignals(place: { website?: string; rating?: number; reviewCount?: number; open24h?: boolean }) {
  const offer = matchOffer(place);
  return {
    rating: place.rating || null, reviewCount: place.reviewCount ?? null, open24h: !!place.open24h,
    offerId: offer.id, offerName: offer.name, offerReason: offer.reason, offerSetup: offer.setupPrice, offerMonthly: offer.monthlyPrice,
  };
}

/** The outreach line describing what to sell this lead. */
function offerLine(lead: any): string {
  const offer = matchOffer(lead);
  const price = offer.monthlyPrice
    ? `${offer.setupPrice ? `$${offer.setupPrice} one-time plus ` : ""}$${offer.monthlyPrice}/month`
    : `$${offer.setupPrice} one-time`;
  return `What we're offering them: ${offer.pitch} (${price}). Why they need it: ${offer.reason}. Mention that specific reason; don't mention price in the first email.`;
}

async function invoiceLead(blink: any, userId: string, env: Record<string, string>, stripe: Stripe, lead: any, growthPackagePrice: number, hasEmailProvider: boolean): Promise<{ ok: boolean; message: string }> {
  // Only an open/paid invoice blocks re-invoicing — a voided/uncollectible one should not.
  const existing = await blink.db.invoices.list({ where: { leadId: lead.id, userId }, limit: 5 }) as any[];
  if (existing.some((inv: any) => inv.status === "open" || inv.status === "paid")) {
    return { ok: true, message: `Invoice already exists for ${lead.companyName}.` };
  }
  if (!lead.consentObtained) {
    return { ok: false, message: `Blocked: ${lead.companyName} has not been verified yet. Verify the lead on the Leads page first.` };
  }

  const customer = await findOrCreateCustomer(stripe, lead.contactEmail || "", lead.contactName || lead.companyName);
  const monthly = Number(lead.offerMonthly) || 0;
  const setup = Number(lead.offerSetup) || 0;
  let invoice: Stripe.Invoice;
  let subscriptionId: string | null = null;
  let firstAmount: number;
  let productLabel: string;
  if (lead.offerId && monthly > 0) {
    // Recurring offer: monthly subscription, setup fee (if any) on the first invoice.
    const r = await createRetainerSubscription(stripe, {
      customerId: customer.id, offerId: lead.offerId, offerName: lead.offerName || lead.offerId,
      monthlyCents: Math.round(monthly * 100), setupCents: Math.round(setup * 100),
    });
    invoice = r.invoice;
    subscriptionId = r.subscription.id;
    firstAmount = setup + monthly;
    productLabel = `${lead.offerName} (${setup ? `$${setup.toLocaleString()} setup + ` : ""}$${monthly.toLocaleString()}/mo)`;
  } else {
    firstAmount = lead.offerId && setup > 0 ? setup : growthPackagePrice;
    productLabel = lead.offerName || "AImHighAI Service Plan";
    invoice = await createAndFinalizeInvoice(stripe, {
      customerId: customer.id,
      amountCents: Math.round(firstAmount * 100),
      description: `${productLabel} — ${lead.companyName}`,
    });
  }

  const invoiceId = crypto.randomUUID();
  await blink.db.invoices.create({ id: invoiceId, userId, leadId: lead.id, amount: firstAmount, status: "open", stripeInvoiceId: invoice.id, stripeSubscriptionId: subscriptionId, monthlyAmount: monthly || null });
  await blink.db.invoiceReminders.create({ id: crypto.randomUUID(), userId, invoiceId, reminderType: "initial", status: "pending", escalationLevel: 1 });
  await blink.db.leads.update(lead.id, { status: "proposal" });

  const formattedPrice = firstAmount.toLocaleString();
  const siteUrl = getSiteUrl(env);
  let emailSent = false;
  if (lead.contactEmail && hasEmailProvider && invoice.hosted_invoice_url) {
    const safeContactName = escapeHtml(lead.contactName || "there");
    const safeProductLabel = escapeHtml(productLabel);
    const safeInvoiceUrl = escapeHtml(invoice.hosted_invoice_url);
    const safeSiteUrl = escapeHtml(siteUrl);
    const safeSiteLabel = escapeHtml(siteUrl.replace(/^https?:\/\//, ""));
    emailSent = await sendEmail(env, lead.contactEmail, `Invoice ready — ${productLabel}`,
      `<div style="font-family:Arial,sans-serif;max-width:600px;color:#333;line-height:1.6">
        <p>Hi ${safeContactName},</p>
        <p>Your <strong>${safeProductLabel}</strong> invoice for <strong>$${formattedPrice}</strong> is ready.</p>
        <p><a href="${safeInvoiceUrl}" style="background:#0D9488;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block">View &amp; Pay Invoice</a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:20px 0"/>
        <p style="color:#888;font-size:12px">— AImHighAI<br/><a href="${safeSiteUrl}" style="color:#0D9488">${safeSiteLabel}</a></p>
      </div>`);
  }
  return { ok: true, message: `Real Stripe ${subscriptionId ? `subscription ${subscriptionId}, first invoice` : "invoice"} ${invoice.id} created for $${formattedPrice} — ${productLabel} (${lead.companyName}).${emailSent ? " Emailed to customer." : lead.contactEmail ? " (No email provider key — email not sent, use hosted link.)" : " (No contact email on file.)"}` };
}

/** Company names already in this user's pipeline, lowercased, so discovery can skip them up front instead of fetching-then-discarding. */
async function fetchExistingCompanyNames(blink: any, userId: string): Promise<Set<string>> {
  const leads = await blink.db.leads.list({ where: { userId }, limit: 1000 }) as any[];
  return new Set(leads.map((l: any) => (l.companyName || "").trim().toLowerCase()).filter(Boolean));
}

/**
 * Repurposes one lost lead: finds its nearest competitors (same niche, same
 * city), adds each as a new lead priced below the lost lead's offer, builds
 * each one's audit and website preview from ITS OWN Maps data (never the lost
 * lead's), and sends the lost lead a "no hard feelings" email. New leads start
 * unverified, so outreach to them still waits for the Leads-page check.
 * Returns a one-line summary for the run log.
 */
async function repurposeLostLead(blink: any, userId: string, env: Record<string, string>, lead: any, discountPct: number, hasEmailProvider: boolean): Promise<string> {
  const niche = lead.niche || "plumber";
  const city = cityFromAddress(lead.location);
  if (!city) return `${lead.companyName}: no location on file, skipped.`;
  const excludeNames = await fetchExistingCompanyNames(blink, userId);
  const { places, diagnostic } = await discoverLeadsFromMaps(env, niche, city, MAX_COMPETITORS * 3, excludeNames);
  // Discovery itself failed (missing keys, API error): leave it unmarked so a later run retries.
  if (places.length === 0 && diagnostic) return `${lead.companyName}: competitor search failed (${diagnostic})`;
  const competitors = pickCompetitors(places, lead, excludeNames, MAX_COMPETITORS);
  const backendUrl = getBackendUrl(env);

  for (const place of competitors) {
    const id = crypto.randomUUID();
    const offer = repurposedOffer(place, discountPct);
    const { overallScore, conversionLikelihood, issues } = scoreLeadFromPresence(place);
    await blink.db.leads.create({
      id, userId, companyName: place.companyName, website: place.website || "", phone: place.phone || "", contactEmail: "", contactName: "",
      source: `Repurposed from ${lead.companyName}`, dataSource: "google_maps", niche, location: place.address || city,
      status: "scored", leadScore: overallScore, consentObtained: 0, repurposedFrom: lead.id,
      ...placeSignals(place), offerSetup: offer.setupPrice, offerMonthly: offer.monthlyPrice,
    });
    await blink.db.leadScores.create({ id: crypto.randomUUID(), userId, leadId: id, overallScore, conversionLikelihood, issuesJson: JSON.stringify(issues), potentialServicesValue: firstYearValue(offer) });
    const ctx = { ...place, id, niche, location: place.address || city };
    const audit = JSON.stringify(await buildAuditReportData(env, ctx, overallScore, issues));
    await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: id, type: "audit_report", hostedUrl: `${backendUrl}/preview/audit/${id}`, content: audit });
    const site = JSON.stringify(await buildWebsitePreviewData(env, ctx, issues));
    await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: id, type: "custom_website", hostedUrl: `${backendUrl}/preview/site/${id}`, content: site });
    await blink.db.leads.update(id, { status: "audited" });
  }

  // Only email leads we were already allowed to contact.
  let emailed = false;
  if (competitors.length && lead.contactEmail && lead.consentObtained && hasEmailProvider) {
    const { subject, body: text } = buildNoHardFeelingsEmail(lead, competitors[0].companyName);
    emailed = await sendEmail(env, lead.contactEmail, subject, buildOutreachEmail(lead.contactName, lead.companyName, text, env));
  }
  await blink.db.leads.update(lead.id, { status: "lost", repurposedAt: new Date().toISOString() });
  const names = competitors.map((c) => c.companyName).join(", ");
  return `${lead.companyName}: ${competitors.length} competitor(s) added at ${discountPct}% off${names ? ` (${names})` : ""}; goodbye email ${emailed ? "sent" : "not sent"}.`;
}

/** Source URLs of leads already surfaced by Intent Discovery for this user, so repeat runs skip posts already turned into a lead. */
async function fetchExistingIntentUrls(blink: any, userId: string): Promise<Set<string>> {
  const leads = await blink.db.leads.list({ where: { userId, dataSource: "intent" }, limit: 1000 }) as any[];
  return new Set(leads.map((l: any) => l.intentUrl).filter(Boolean));
}

async function scoreLead(blink: any, userId: string, lead: any, growthPackagePrice: number) {
  // Intent-sourced leads already carry a meaningful score from Intent Discovery
  // (real expressed purchase intent) — recomputing from presence signals would
  // just clobber it with a generic low score, since these leads have no
  // website/phone on file by design (we only have the post, not a business profile).
  const isIntentLead = lead.dataSource === "intent" && typeof lead.intentScore === "number";
  const { overallScore, conversionLikelihood, issues } = isIntentLead
    ? { overallScore: lead.intentScore, conversionLikelihood: lead.intentScore, issues: [`Expressed purchase intent: "${lead.intentContext || ""}"`] }
    : scoreLeadFromPresence({ website: lead.website, phone: lead.phone, rating: lead.rating, reviewCount: lead.reviewCount });
  const issuesJson = JSON.stringify(issues);
  const offer = isIntentLead ? null : matchOffer(lead);
  const potentialServicesValue = offer ? firstYearValue(offer) : growthPackagePrice;
  const existing = await blink.db.leadScores.list({ where: { leadId: lead.id, userId }, limit: 1 }) as any[];
  if (existing.length > 0) {
    await blink.db.leadScores.update(existing[0].id, { overallScore, conversionLikelihood, issuesJson, potentialServicesValue });
  } else {
    await blink.db.leadScores.create({ id: crypto.randomUUID(), userId, leadId: lead.id, overallScore, conversionLikelihood, issuesJson, potentialServicesValue });
  }
  await blink.db.leads.update(lead.id, {
    status: "scored", leadScore: overallScore,
    ...(offer ? { offerId: offer.id, offerName: offer.name, offerReason: offer.reason, offerSetup: offer.setupPrice, offerMonthly: offer.monthlyPrice } : {}),
  });
}

async function runOutreachForLead(blink: any, userId: string, env: Record<string, string>, lead: any, hasEmailProvider: boolean): Promise<boolean> {
  // Intent-sourced leads get a warm reference to the actual post they wrote, instead
  // of a cold "we built you a preview" pitch — that's the whole point of this source.
  const prompt = lead.dataSource === "intent" && lead.intentContext
    ? `Write a 4-sentence warm outreach email for ${lead.companyName} (${lead.contactName || "there"}). They recently posted publicly: "${lead.intentContext}". Open by naturally referencing that you saw their post (don't be creepy/stalker-ish about it — light touch), briefly mention you help ${lead.niche || "businesses like theirs"} with exactly that problem, offer a no-pressure look at what you'd suggest, end with a low-pressure yes/no question. Conversational, not salesy.`
    : `Write a 4-sentence cold outreach email for ${lead.companyName} (${lead.contactName || "decision maker"}). ${offerLine(lead)} Mention you put together a free preview/audit for them, offer a no-pressure look, end with a yes/no question. Conversational, not salesy.`;
  const emailBody = await generateAIContent(env, prompt);
  const existingSeq = await blink.db.outreachSequences.list({ where: { leadId: lead.id, userId }, limit: 1 }) as any[];
  let sequenceId: string;
  let step: number;
  if (existingSeq.length === 0) {
    sequenceId = crypto.randomUUID();
    step = 1;
    await blink.db.outreachSequences.create({ id: sequenceId, userId, leadId: lead.id, step, status: "sent", emailSentAt: new Date().toISOString(), lastSentAt: new Date().toISOString(), lastEmailBody: emailBody });
  } else {
    sequenceId = existingSeq[0].id;
    step = Math.min((existingSeq[0].step || 1) + 1, 5);
    await blink.db.outreachSequences.update(sequenceId, { step, lastSentAt: new Date().toISOString(), lastEmailBody: emailBody });
  }
  await blink.db.outreachAnalytics.create({ id: crypto.randomUUID(), userId, sequenceId, leadId: lead.id, step, eventType: "sent", metadata: JSON.stringify({ channel: "email" }) });
  let emailSent = false;
  if (lead.contactEmail && hasEmailProvider) {
    emailSent = await sendEmail(env, lead.contactEmail, `Preview site ready for ${lead.companyName}`, buildOutreachEmail(lead.contactName, lead.companyName, emailBody, env));
  }
  await blink.db.leads.update(lead.id, { status: "outreach_sent" });
  return emailSent;
}

async function generateAssetsForLead(blink: any, userId: string, env: Record<string, string>, lead: any) {
  const scores = await blink.db.leadScores.list({ where: { leadId: lead.id, userId }, limit: 1 }) as any[];
  const score = scores[0];
  let realIssues: string[] = [];
  try { realIssues = score?.issuesJson ? JSON.parse(score.issuesJson) : []; } catch { /* ignore malformed */ }
  const backendUrl = getBackendUrl(env);

  const audit = JSON.stringify(await buildAuditReportData(env, lead, score?.overallScore, realIssues));
  const existing = await blink.db.generatedAssets.list({ where: { leadId: lead.id, userId, type: "audit_report" }, limit: 1 }) as any[];
  if (existing.length > 0) { await blink.db.generatedAssets.update(existing[0].id, { content: audit }); }
  else { await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: lead.id, type: "audit_report", hostedUrl: `${backendUrl}/preview/audit/${lead.id}`, content: audit }); }

  const site = JSON.stringify(await buildWebsitePreviewData(env, lead, realIssues));
  const existWeb = await blink.db.generatedAssets.list({ where: { leadId: lead.id, userId, type: "custom_website" }, limit: 1 }) as any[];
  if (existWeb.length > 0) { await blink.db.generatedAssets.update(existWeb[0].id, { content: site }); }
  else { await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: lead.id, type: "custom_website", hostedUrl: `${backendUrl}/preview/site/${lead.id}`, content: site }); }

  await blink.db.leads.update(lead.id, { status: "audited" });
}

interface AuditFinding {
  title: string;
  severity: "critical" | "high" | "medium";
  description: string;
  fix: string;
  impact: string;
}

interface AuditReportData {
  executiveSummary: string;
  findings: AuditFinding[];
  quickWins: string[];
  projectedImpact: string;
  nextSteps: string;
}

interface WebsitePreviewData {
  heroHeadline: string;
  heroSubheadline: string;
  trustBadges: string[];
  pillars: { title: string; description: string }[];
  cta: string;
}

const CONSULTANT_SYSTEM_PROMPT = "You are a senior partner at a boutique digital growth agency that charges $4,997+ for growth packages. You write like someone who has personally audited thousands of local businesses — confident, specific, numbers-driven, zero fluff, zero generic marketing-speak. Every claim should sound like it came from actually looking at real data, never like a template with the business name swapped in. You never fabricate specific facts you weren't given (exact traffic numbers, named competitors, etc.) — instead you reason confidently from the real signals provided and industry-standard local-SEO economics.";

async function buildAuditReportData(env: Record<string, string>, lead: any, overallScore: number | undefined, realIssues: string[]): Promise<AuditReportData> {
  const groundingFacts = [
    `Lead score: ${overallScore ?? "unscored"}/100 (higher = more digital-presence gaps = more opportunity for us)`,
    lead.website ? `Website on file: ${lead.website}` : "No website found in Google Business listing — this alone is a critical, provable gap.",
    realIssues.length ? `Real, verified presence gaps already detected: ${realIssues.join("; ")}` : "No specific gaps pre-detected — reason from typical issues for this niche.",
  ].join("\n");

  const prompt = `Write a high-ticket SEO/AEO growth audit for ${lead.companyName}, a ${lead.niche || "local"} business in ${lead.location || "N/A"}.

REAL DATA TO GROUND THIS IN (do not contradict these, build the narrative around them):
${groundingFacts}

Return JSON matching exactly this schema:
{
  "executiveSummary": "3-4 sentences, confident consultant voice, referencing the real data above specifically — this is the opening of a report someone is about to be asked to pay $4,997 for, make it sound like it",
  "findings": [
    {"title": "specific finding name (e.g. 'No Local Schema Markup on Service Pages')", "severity": "critical|high|medium", "description": "1-2 sentences on what's wrong and why it matters for THIS niche/location", "fix": "1-2 sentences, concrete and specific recommended fix", "impact": "one sentence quantifying the business cost/opportunity in plain terms — e.g. leads lost per month, ranking positions, revenue range — framed as a realistic estimate, not a guarantee"}
    — exactly 5 of these, ordered most severe first, at least 2 must be "critical"
  ],
  "quickWins": ["3 specific, concrete actions with a believable 30-day timeline"],
  "projectedImpact": "2-3 sentences giving a realistic dollar-range estimate of what fixing these gaps is worth annually for a business like this, framed as an estimate based on industry conversion benchmarks — not a guarantee",
  "nextSteps": "2 sentences, confident and consultative, making the case for booking a strategy call — no hard pressure, assumes the reader is already convinced by the data above"
}`;
  const data = await generateStructuredContent<AuditReportData>(env, prompt, 1400, CONSULTANT_SYSTEM_PROMPT);
  if (data && Array.isArray(data.findings) && data.findings.length > 0) return data;
  // Fallback keeps the page non-empty even if every AI provider is down/unparseable.
  return {
    executiveSummary: `A full audit for ${lead.companyName} is being finalized — check back shortly, or contact us to accelerate this report.`,
    findings: [],
    quickWins: [],
    projectedImpact: "Full financial impact analysis pending.",
    nextSteps: "Book a free strategy call to see the full breakdown.",
  };
}

async function buildWebsitePreviewData(env: Record<string, string>, lead: any, realIssues: string[]): Promise<WebsitePreviewData> {
  const context = realIssues.length ? `Known real gaps in their current presence: ${realIssues.join("; ")}.` : "";
  const prompt = `Write the copy for a high-converting landing page preview for ${lead.companyName}, a ${lead.niche || "local"} business in ${lead.location || "N/A"}. ${context}
This preview is a sales asset used to win them as a client — it must read like a real, polished, professional website written by someone who understands their specific industry and locale, not generic template filler that could apply to any business.

Return JSON matching exactly this schema:
{
  "heroHeadline": "a punchy, specific 6-10 word hero headline referencing their actual niche/location — should sound like a real ad, not a placeholder",
  "heroSubheadline": "a compelling 15-25 word subheadline that builds credibility and urgency, specific to this niche's buying behavior",
  "trustBadges": ["3 short (2-4 word) trust/credibility badges relevant to this niche, e.g. 'Licensed & Insured', 'Same-Day Response', '5-Star Rated' — pick ones that make sense for THIS business type"],
  "pillars": [{"title": "3-4 word title", "description": "one specific, benefit-driven sentence"} — exactly 3, each a distinct, niche-relevant service/value pillar],
  "cta": "a punchy 2-5 word call to action button label appropriate for this niche's buying behavior (e.g. urgent services get 'Call Now', consultative services get 'Book a Free Consult')"
}`;
  const data = await generateStructuredContent<WebsitePreviewData>(env, prompt, 1000, CONSULTANT_SYSTEM_PROMPT);
  if (data && Array.isArray(data.pillars) && data.pillars.length > 0) return data;
  return {
    heroHeadline: `${lead.companyName} — Built to Grow`,
    heroSubheadline: "A modern, high-converting web presence tailored to your business.",
    trustBadges: [],
    pillars: [],
    cta: "Get Started",
  };
}

async function runFullPipeline(blink: any, userId: string, updateRun: Function, env: Record<string, string>, mapsKey: string, niche: string, location: string, growthPackagePrice: number, hasEmailProvider: boolean, canUseOutreach = true) {
  // Stage 1: Discovery (Maps → AI fallback)
  await updateRun("running", 8, `Stage 1: Searching "${niche}" in "${location}"...`);
  const excludeNames = await fetchExistingCompanyNames(blink, userId);
  let { places, diagnostic } = await discoverLeadsFromMaps(env, niche, location, 5, excludeNames);
  let source = "Google Maps API";
  if (places.length === 0) {
    await updateRun("running", 12, `${diagnostic} Using AI discovery for "${niche}" in "${location}"...`);
    const aiResult = await discoverLeadsViaAI(env, niche, location, 5, excludeNames);
    places = aiResult.places;
    diagnostic = aiResult.diagnostic;
    source = "AI Discovery";
  }
  if (places.length === 0) { await updateRun("failed", 0, diagnostic || `No leads found for "${niche}" in "${location}". Try a broader query.`); return; }
  const newLeads: any[] = [];
  for (const place of places) {
    const { overallScore } = scoreLeadFromPresence(place);
    const id = crypto.randomUUID();
    const dataSource = source === "Google Maps API" ? "google_maps" : "ai_estimated";
    await blink.db.leads.create({ id, userId, companyName: place.companyName, website: place.website || "", phone: place.phone || "", contactEmail: "", contactName: "", source, dataSource, niche, location: place.address || location, status: "new", leadScore: overallScore, consentObtained: 0, ...placeSignals(place) });
    newLeads.push({ ...place, id, leadScore: overallScore });
  }
  await updateRun("running", 22, `Discovered ${newLeads.length} new leads. Scoring...`);
  // Stage 2: Scoring
  for (const lead of newLeads) {
    const { overallScore, conversionLikelihood, issues } = scoreLeadFromPresence(lead);
    await blink.db.leadScores.create({ id: crypto.randomUUID(), userId, leadId: lead.id, overallScore, conversionLikelihood, issuesJson: JSON.stringify(issues), potentialServicesValue: firstYearValue(matchOffer(lead)) });
    await blink.db.leads.update(lead.id, { status: "scored", leadScore: overallScore });
    lead.overallScore = overallScore;
    lead.realIssues = issues;
  }
  await updateRun("running", 42, "Stage 3: Generating AI audit reports & website previews...");
  // Stage 3: Assets — same structured generators as the standalone Asset
  // Generation agent, so Full Pipeline output looks identical (real, sellable
  // pages, not a bare paragraph of text).
  const backendUrl = getBackendUrl(env);
  for (const lead of newLeads) {
    const leadCtx = { ...lead, location: lead.address || location, niche };
    const audit = JSON.stringify(await buildAuditReportData(env, leadCtx, lead.overallScore, lead.realIssues || []));
    await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: lead.id, type: "audit_report", hostedUrl: `${backendUrl}/preview/audit/${lead.id}`, content: audit });
    const site = JSON.stringify(await buildWebsitePreviewData(env, leadCtx, lead.realIssues || []));
    await blink.db.generatedAssets.create({ id: crypto.randomUUID(), userId, leadId: lead.id, type: "custom_website", hostedUrl: `${backendUrl}/preview/site/${lead.id}`, content: site });
    await blink.db.leads.update(lead.id, { status: "audited" });
  }
  let outreachSent = 0, outreachSkipped = 0;
  if (!canUseOutreach) {
    await updateRun("running", 68, "Stage 4: Outreach skipped (upgrade to Review Growth+ to unlock outreach)...");
    outreachSkipped = newLeads.length;
  } else {
    await updateRun("running", 68, "Stage 4: Creating outreach sequences (consented leads only)...");
    // Stage 4: Outreach — freshly discovered leads default to consentObtained: 0, so
    // this stage only sends for leads a human has already verified via the Leads page.
    // Un-consented leads stay at "audited" so they show up for manual review/verification.
    for (const lead of newLeads) {
      const freshLead = (await blink.db.leads.list({ where: { id: lead.id, userId }, limit: 1 }) as any[])[0];
      if (!freshLead?.consentObtained) { outreachSkipped++; continue; }
      const seqId = crypto.randomUUID();
      const emailBody = await generateAIContent(env, `Write a 4-sentence cold outreach email for ${lead.companyName} (${niche} in ${lead.address || location}). ${offerLine(lead)} Mention you put together a free preview/audit for them, offer a no-pressure look, end with a yes/no question. Conversational, not salesy.`);
      await blink.db.outreachSequences.create({ id: seqId, userId, leadId: lead.id, step: 1, status: "sent", emailSentAt: new Date().toISOString(), lastSentAt: new Date().toISOString(), lastEmailBody: emailBody });
      await blink.db.outreachAnalytics.create({ id: crypto.randomUUID(), userId, sequenceId: seqId, leadId: lead.id, step: 1, eventType: "sent", metadata: JSON.stringify({ automated: true }) });
      if (freshLead.contactEmail && hasEmailProvider) {
        await sendEmail(env, freshLead.contactEmail, `Preview site ready for ${lead.companyName}`, buildOutreachEmail(freshLead.contactName, lead.companyName, emailBody, env));
      }
      await blink.db.leads.update(lead.id, { status: "outreach_sent" });
      outreachSent++;
    }
  }
  await updateRun("running", 85, "Stage 5: Qualifying Agent reviewing...");
  // Stage 5: Qualify high-scorers
  let qualified = 0;
  for (const lead of newLeads) {
    if ((lead.leadScore || 0) >= 60) { await blink.db.leads.update(lead.id, { status: "qualified" }); qualified++; }
  }
  await updateRun("success", 100, `Full pipeline: ${newLeads.length} discovered → scored → AI-audited → ${outreachSent} outreach sent (${outreachSkipped} awaiting verification) → ${qualified} auto-qualified. Niche: "${niche}", Location: "${location}".`);
}
