import { Hono } from "hono";
import { serverDb } from "../lib/db.js";
import { requireUser, isOwnerEmail } from "../lib/auth.js";
import { resolveUserEntitlements } from "../stripe.js";
import { OFFERS, isOfferId, matchOffer, type Offer } from "../lib/offers.js";

const optinsAdminApp = new Hono<{ Bindings: Record<string, string> }>();

interface OptinRow {
  id: string;
  email: string;
  name?: string | null;
  business?: string | null;
  city?: string | null;
  phone?: string | null;
  magnet: string;
  consent?: boolean;
  source?: string | null;
  utm?: Record<string, unknown> | null;
  details?: Record<string, unknown> | null;
  createdAt?: string | null;
}

function resolveOfferForOptin(optin: OptinRow): Offer {
  const details = (optin.details && typeof optin.details === "object") ? optin.details : {};
  const rawOffer = details.offer;
  if (isOfferId(rawOffer)) {
    return {
      ...OFFERS[rawOffer],
      reason: `Matched from ${optin.magnet === "lead-leak-audit" ? "Lead Leak Audit" : "public opt-in"}`,
    };
  }
  if (optin.magnet === "missed-call-calculator") {
    return {
      ...OFFERS.missed_call,
      reason: "Completed Missed-Call Cost Calculator",
    };
  }
  return matchOffer({ website: "", reviewCount: 0 });
}

async function authorize(env: Record<string, string>, authHeader: string | null) {
  let user: { id: string; email: string };
  try {
    user = await requireUser(env, authHeader);
  } catch (e: any) {
    return { ok: false as const, status: 401 as const, error: e.message };
  }
  const entitlements = await resolveUserEntitlements(env, user);
  if (!isOwnerEmail(user.email) && !entitlements.canRunPipeline) {
    return {
      ok: false as const,
      status: 403 as const,
      error: "An active paid plan is required to view and import Opt-ins.",
    };
  }
  return { ok: true as const, user, entitlements };
}

// GET /api/optins — list recent public opt-ins with per-user conversion status
optinsAdminApp.get("/", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  const auth = await authorize(env, c.req.header("Authorization") || null);
  if (!auth.ok) return c.json({ error: auth.error }, auth.status);

  const blink = serverDb(env);
  try {
    const [optins, userLeads] = await Promise.all([
      blink.db.optins.list<OptinRow>({ orderBy: { createdAt: "desc" }, limit: 100 }),
      blink.db.leads.list<any>({ where: { userId: auth.user.id }, limit: 500 }),
    ]);

    const convertedByRef = new Map<string, string>();
    const convertedByEmail = new Map<string, string>();
    for (const lead of userLeads) {
      if (typeof lead.referralCode === "string" && lead.referralCode.startsWith("optin:")) {
        convertedByRef.set(lead.referralCode.slice("optin:".length), lead.id);
      }
      if (lead.source === "free_audit_optin" && typeof lead.contactEmail === "string" && lead.contactEmail.trim()) {
        convertedByEmail.set(lead.contactEmail.trim().toLowerCase(), lead.id);
      }
    }

    const items = optins.map((row) => {
      const emailKey = (row.email || "").trim().toLowerCase();
      const convertedLeadId = convertedByRef.get(row.id) || (emailKey ? convertedByEmail.get(emailKey) : undefined) || null;
      const offer = resolveOfferForOptin(row);
      return {
        ...row,
        matchedOfferId: offer.id,
        matchedOfferName: offer.name,
        converted: Boolean(convertedLeadId),
        convertedLeadId,
      };
    });

    return c.json({ optins: items });
  } catch (e: any) {
    return c.json({ error: e.message || "Failed to load opt-ins." }, 500);
  }
});

// POST /api/optins/:id/convert — idempotently import an opt-in into verified pipeline leads
optinsAdminApp.post("/:id/convert", async (c) => {
  const env = (c.env || {}) as Record<string, string>;
  const auth = await authorize(env, c.req.header("Authorization") || null);
  if (!auth.ok) return c.json({ error: auth.error }, auth.status);

  const id = c.req.param("id")?.trim();
  if (!id) return c.json({ error: "Missing opt-in id." }, 400);

  const blink = serverDb(env);
  try {
    const rows = await blink.db.optins.list<OptinRow>({ where: { id }, limit: 1 });
    const optin = rows[0];
    if (!optin) return c.json({ error: "Opt-in not found." }, 404);

    const refKey = `optin:${optin.id}`;
    const existingByRef = await blink.db.leads.list<any>({
      where: { userId: auth.user.id, referralCode: refKey },
      limit: 1,
    });
    if (existingByRef[0]) {
      return c.json({ ok: true, alreadyConverted: true, lead: existingByRef[0] }, 200);
    }

    const emailNormalized = (optin.email || "").trim().toLowerCase();
    if (emailNormalized) {
      const existingFromOptins = await blink.db.leads.list<any>({
        where: { userId: auth.user.id, source: "free_audit_optin" },
        limit: 500,
      });
      const existingMatch = existingFromOptins.find(
        (l) => typeof l.contactEmail === "string" && l.contactEmail.trim().toLowerCase() === emailNormalized
      );
      if (existingMatch) {
        return c.json({ ok: true, alreadyConverted: true, lead: existingMatch }, 200);
      }
    }

    const details = (optin.details && typeof optin.details === "object") ? optin.details : {};
    const offer = resolveOfferForOptin(optin);
    const auditScore = typeof details.auditScore === "number" && Number.isFinite(details.auditScore)
      ? Math.max(0, Math.min(100, Math.round(details.auditScore)))
      : 78;
    const niche = typeof details.trade === "string" && details.trade.trim()
      ? details.trade.trim()
      : optin.magnet === "missed-call-calculator"
        ? "Home Services"
        : "Local Service";

    const lead = await blink.db.leads.create({
      id: crypto.randomUUID(),
      userId: auth.user.id,
      companyName: (optin.business || "").trim() || (optin.name || "").trim() || optin.email,
      contactName: (optin.name || "").trim(),
      contactEmail: (optin.email || "").trim(),
      phone: (optin.phone || "").trim(),
      website: "",
      location: (optin.city || "").trim(),
      niche,
      source: "free_audit_optin",
      dataSource: "optin",
      referralCode: refKey,
      status: "new",
      consentObtained: 1,
      leadScore: auditScore,
      offerId: offer.id,
      offerName: offer.name,
      offerReason: offer.reason,
      offerSetup: offer.setupPrice,
      offerMonthly: offer.monthlyPrice,
    });

    return c.json({ ok: true, alreadyConverted: false, lead }, 201);
  } catch (e: any) {
    return c.json({ error: e.message || "Failed to convert opt-in." }, 500);
  }
});

export default optinsAdminApp;
