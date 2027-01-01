// Shared lead-magnet form handler, L1->L4 Consequence Audit renderer & funnel telemetry.
// Any <form data-magnet="..."> posts to /api/optin and emits non-blocking telemetry to /api/analytics/event.
(function () {
  var params = new URLSearchParams(location.search);
  var utm = {};
  ["utm_source", "utm_medium", "utm_campaign", "utm_content", "ref", "plan"].forEach(function (k) {
    if (params.get(k)) utm[k] = params.get(k);
  });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function fmtMoney(n) {
    return "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
  }

  function getSessionId() {
    try {
      var sid = sessionStorage.getItem("aim_funnel_sid");
      if (!sid) {
        sid = "s_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        sessionStorage.setItem("aim_funnel_sid", sid);
      }
      return sid;
    } catch (_) {
      return "s_anon";
    }
  }

  function getSourceLabel() {
    if (utm.utm_source) return utm.utm_source;
    if (utm.ref) return "ref:" + utm.ref;
    if (document.referrer) {
      try {
        return new URL(document.referrer).hostname || location.pathname;
      } catch (_) {
        return location.pathname;
      }
    }
    return location.pathname || "direct";
  }

  function trackFunnelEvent(eventName, extra) {
    try {
      var payload = Object.assign(
        {
          event: eventName,
          sessionId: getSessionId(),
          source: getSourceLabel(),
        },
        extra || {}
      );
      fetch("/api/analytics/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(function () {});
    } catch (_) {
      // Never block or break UX on telemetry failure.
    }
  }

  window.aimTrackFunnel = trackFunnelEvent;
  window.aimFunnelSource = getSourceLabel;

  // Record initial landing view for public acquisition tools.
  trackFunnelEvent("landing_viewed", { metadata: { path: location.pathname } });

  var SEVERITY_STYLE = {
    bad: {
      badge: "Critical.",
      bg: "rgba(220,38,38,0.14)",
      border: "rgba(220,38,38,0.45)",
      color: "#EF4444",
    },
    warn: {
      badge: "Careful.",
      bg: "rgba(245,158,11,0.12)",
      border: "rgba(245,158,11,0.38)",
      color: "#F59E0B",
    },
    good: {
      badge: "Note.",
      bg: "rgba(16,185,129,0.12)",
      border: "rgba(16,185,129,0.38)",
      color: "#10B981",
    },
  };

  function renderFindingCard(f) {
    var st = SEVERITY_STYLE[f.severity] || SEVERITY_STYLE.warn;
    var label = f.severityLabel || st.badge;
    var text = f.consequence || f.detail || "";
    var body = text.indexOf(label) === 0 ? text.slice(label.length).trim() : text;
    return (
      '<div style="background:#16191F;border:1px solid ' + st.border + ';border-radius:12px;padding:16px;margin:10px 0">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">' +
      '<span style="font-weight:700;color:#FFFFFF;font-size:15px">' + esc(f.headline) + "</span>" +
      '<span style="background:' + st.bg + ";color:" + st.color + ';border:1px solid ' + st.border + ';border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700">' + esc(label) + "</span>" +
      "</div>" +
      '<p style="margin:0;color:#D1D5DB;font-size:14px;line-height:1.55"><strong style="color:' + st.color + '">' + esc(label) + "</strong> " + esc(body) + "</p>" +
      "</div>"
    );
  }

  function renderReport(r, email, ctx) {
    var el = document.getElementById("audit-result");
    if (!el || !r) return;
    var niche = (ctx && ctx.niche) || "";
    var city = r.city || (ctx && ctx.city) || "";
    var o = r.offer;

    trackFunnelEvent("audit_result_viewed", {
      niche: niche,
      city: city,
      offerId: o ? o.id : undefined,
      metadata: { score: r.score, found: !!r.found },
    });

    var loss = r.estimatedMonthlyLoss;
    var scoreColor = r.score >= 75 ? "#10B981" : r.score >= 50 ? "#F59E0B" : "#EF4444";
    var l1Headline = r.headline || (r.found ? r.business + " scored " + r.score + "/100 in " + city + "." : "Critical. We could not find " + r.business + " on Google Maps in " + city + ", sending urgent local callers to competing shops.");

    var lossBanner = loss
      ? '<div style="background:#07080A;border:1px solid rgba(220,38,38,0.45);border-radius:12px;padding:18px;margin-top:16px">' +
        '<div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#EF4444">Estimated Monthly Leak</div>' +
        '<div style="font-size:32px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;margin:4px 0">' +
        fmtMoney(loss.low) + " – " + fmtMoney(loss.high) + '<span style="font-size:16px;color:#9CA3AF;font-weight:600">/mo</span></div>' +
        '<p style="margin:0;color:#D1D5DB;font-size:14px">' + esc(loss.summary) + "</p>" +
        (Array.isArray(loss.assumptions) && loss.assumptions.length
          ? '<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;color:#9CA3AF;font-weight:600">View conservative math assumptions</summary>' +
            '<ul style="margin:8px 0 0;padding-left:18px;color:#9CA3AF;font-size:12px">' +
            loss.assumptions.map(function (a) { return '<li style="margin:3px 0">' + esc(a) + "</li>"; }).join("") +
            "</ul></details>"
          : "") +
        "</div>"
      : "";

    var rows = (r.findings || []).map(renderFindingCard).join("");
    var fixes = (r.topFixes || []).map(function (f) {
      return '<li style="margin:8px 0;color:#E5E7EB">' + esc(f) + "</li>";
    }).join("");
    var comp = r.competitors && r.competitors.length
      ? '<div style="background:#16191F;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px;margin-top:14px">' +
        '<div style="font-size:13px;font-weight:700;color:#FFFFFF;margin-bottom:8px">Local Competitors Capturing Those Calls</div>' +
        '<ul style="margin:0;padding-left:18px;color:#9CA3AF;font-size:14px">' +
        r.competitors.map(function (c) {
          return '<li style="margin:4px 0"><strong style="color:#FFFFFF">' + esc(c.name) + "</strong>: " + c.reviewCount + " reviews" + (c.rating ? " · " + c.rating + "★" : "") + "</li>";
        }).join("") +
        "</ul></div>"
      : "";

    var priceText = o
      ? (o.setupPrice ? fmtMoney(o.setupPrice) + " setup + " : "") + fmtMoney(o.monthlyPrice) + "/mo"
      : "";
    var offerCard = o
      ? '<div style="background:linear-gradient(180deg, rgba(220,38,38,0.12) 0%, #111317 100%);border:1px solid rgba(220,38,38,0.5);border-radius:14px;padding:22px;margin-top:20px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
        '<span style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#10B981">L4 · Matched Fix Plan</span>' +
        '<span style="font-size:14px;font-weight:700;color:#FFFFFF">' + esc(priceText) + "</span>" +
        "</div>" +
        '<h3 style="margin:8px 0 6px;color:#FFFFFF;font-size:21px">' + esc(o.name) + "</h3>" +
        '<p style="margin:0 0 10px;color:#D1D5DB;font-size:15px"><strong style="color:#10B981">Note.</strong> Matched because: ' + esc(o.reason || "it addresses your highest-cost gap first") + ". Includes " + esc(o.pitch) + ".</p>" +
        '<button type="button" class="btn" id="buy-offer" style="width:100%;margin-top:8px;background:#DC2626">Activate ' + esc(o.name) + " →</button>" +
        '<p class="mute" style="font-size:13px;margin:10px 0 0;text-align:center">Secure Stripe checkout · No long-term contract · Cancel anytime.</p>' +
        "</div>"
      : "";

    var mailto = o
      ? "mailto:amber@aimhighai.io?subject=" + encodeURIComponent("Activate " + o.name + " for " + r.business)
      : "";
    var today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

    el.innerHTML =
      '<div style="margin-top:24px;padding-top:20px;border-top:1px solid rgba(255,255,255,0.10)">' +
      '<p class="print-only mute">AImHighAI · Lead Leak Audit · ' + esc(city) + " · " + today + " · www.aimhighai.io</p>" +
      '<div class="no-print" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">' +
      '<span style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#10B981">L1 · Executive Diagnosis</span>' +
      '<button type="button" class="btn btn-secondary" id="print-report" style="padding:8px 14px;font-size:13px">⬇ Save as PDF / Print</button>' +
      "</div>" +
      '<div style="background:#111317;border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:20px">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap">' +
      '<h2 style="margin:0;color:#FFFFFF;font-size:24px">' + esc(r.business) + "</h2>" +
      '<div style="font-size:28px;font-weight:800;color:' + scoreColor + '">' + r.score + '<span style="font-size:15px;color:#9CA3AF">/100</span></div>' +
      "</div>" +
      '<p style="margin:10px 0 0;color:#F4F5F7;font-size:16px;line-height:1.5">' + esc(l1Headline) + "</p>" +
      lossBanner +
      "</div>" +
      '<details open style="background:#111317;border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:18px;margin-top:16px">' +
      '<summary style="cursor:pointer;font-weight:700;color:#FFFFFF;font-size:16px">L2 · Leak Mechanics (4-Point Check)</summary>' +
      '<div style="margin-top:12px">' + rows + "</div>" +
      "</details>" +
      '<details open style="background:#111317;border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:18px;margin-top:16px">' +
      '<summary style="cursor:pointer;font-weight:700;color:#FFFFFF;font-size:16px">L3 · Top 3 Fixes &amp; Local Competitors</summary>' +
      '<ol style="margin:12px 0 0;padding-left:20px">' + fixes + "</ol>" +
      comp +
      "</details>" +
      offerCard +
      "</div>";

    var buy = document.getElementById("buy-offer");
    if (buy && o) {
      buy.addEventListener("click", async function () {
        trackFunnelEvent("offer_cta_clicked", {
          niche: niche,
          city: city,
          offerId: o.id,
          metadata: { placement: "audit_l4_card", score: r.score },
        });
        trackFunnelEvent("checkout_started", {
          niche: niche,
          city: city,
          offerId: o.id,
        });
        buy.disabled = true;
        buy.innerHTML = '<span class="spin" aria-hidden="true"></span>Opening secure checkout…';
        try {
          var res = await fetch("/api/stripe/offer-checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ offerId: o.id, business: r.business, email: email || "" }),
          });
          var data = await res.json().catch(function () { return {}; });
          if (res.ok && data.url) {
            location.href = data.url;
            return;
          }
          throw new Error(data.error || "unavailable");
        } catch (_) {
          location.href = mailto;
          buy.disabled = false;
          buy.textContent = "Activate " + o.name + " →";
        }
      });
    }

    var printBtn = document.getElementById("print-report");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        var oldTitle = document.title;
        document.title = "Lead Leak Audit - " + r.business;
        window.print();
        setTimeout(function () { document.title = oldTitle; }, 1000);
      });
    }

    el.scrollIntoView({ behavior: "smooth" });
  }

  // Back from Stripe Checkout.
  if (params.get("paid") === "1" || params.get("canceled") === "1") {
    if (params.get("paid") === "1") {
      trackFunnelEvent("paid_conversion", { offerId: params.get("offer") || undefined });
    }
    var form0 = document.querySelector("form[data-magnet]");
    var note = document.createElement("div");
    note.className = "card";
    note.setAttribute("role", "status");
    note.style.margin = "0 0 16px";
    note.innerHTML = params.get("paid") === "1"
      ? '<b style="color:#10B981">Note. Payment received.</b><br>We will email you within 1 business day to begin setup.'
      : "Checkout was canceled. No charge was made. You can run the audit again anytime.";
    if (form0 && form0.parentNode) form0.parentNode.insertBefore(note, form0);
  }

  document.querySelectorAll("form[data-magnet]").forEach(function (form) {
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var btn = form.querySelector("button[type=submit]");
      var msg = form.querySelector(".msg");
      var f = new FormData(form);
      var consentBox = form.querySelector("input[name=consent]");
      var details = {};
      form.querySelectorAll("[data-detail]").forEach(function (el) {
        var n = Number(el.value);
        details[el.name] = isNaN(n) || el.value === "" ? el.value : n;
      });
      var niche = String(details.trade || "");
      var city = String(f.get("city") || "");
      var payload = {
        magnet: form.dataset.magnet,
        email: f.get("email"),
        name: f.get("name"),
        business: f.get("business"),
        city: city,
        phone: f.get("phone"),
        hp_extra: f.get("hp_extra"),
        consent: !!(consentBox && consentBox.checked),
        consentText: consentBox ? consentBox.parentElement.textContent.trim() : "",
        source: location.pathname + (document.referrer ? " ← " + document.referrer : ""),
        utm: utm,
        details: details,
      };
      var isAudit = form.dataset.magnet === "lead-leak-audit";
      var isCalc = form.dataset.magnet === "missed-call-calculator";

      if (isAudit) {
        trackFunnelEvent("audit_started", { niche: niche, city: city });
      } else if (isCalc) {
        trackFunnelEvent("calculator_completed", {
          niche: niche || "home_services",
          offerId: "missed_call",
          metadata: {
            missedCallsPerWeek: Number(details.missedCallsPerWeek) || 0,
            avgJob: Number(details.avgJob) || 0,
          },
        });
      }

      btn.disabled = true;
      msg.className = "msg";
      msg.innerHTML = '<span class="spin" aria-hidden="true"></span>' +
        (isAudit ? "Checking Google Maps, reviews and competitors… (about 30 seconds)" : "Sending…");
      try {
        var r = await fetch("/api/optin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        var data = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(data.error || "Something went wrong. Please try again.");
        msg.className = "msg ok";
        if (isAudit && !data.report) {
          msg.textContent = "Got it. We could not complete the live check right now, so we will email your audit within 1 business day.";
        } else {
          msg.textContent = form.dataset.success || "Got it. Check your inbox.";
        }
        if (isAudit && data.report) {
          trackFunnelEvent("audit_completed", {
            niche: niche,
            city: city,
            offerId: data.report.offer ? data.report.offer.id : undefined,
            metadata: { score: data.report.score, found: !!data.report.found },
          });
          renderReport(data.report, f.get("email"), { niche: niche, city: city });
        }
        form.reset();
      } catch (err) {
        msg.className = "msg err";
        msg.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  });
})();
