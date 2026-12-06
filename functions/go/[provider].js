// GET /go/<provider>?r=<route>  -> counts the click, then sends the visitor to the provider (affiliate link if set).
// An affiliateUrl may contain {route}, which is replaced with the route so networks can report earnings per route.
// Non-transfer partners (flights, eSIMs, house-calculator sponsors) come from data/partners.json:
//   /go/flights?o=LON&d=NBO&r=fly-kenya   /go/esim?r=fly-kenya   /go/<sponsor-id>?r=build-kenya
import { siteData, CLICK_PREFIX, fillRouteUrl } from "../_lib.js";
import { TRAVEL_IDS, flightTarget, esimTarget, sponsorTarget, extrasFor, extraTarget } from "../../src/partner-links.mjs";

let flightPlaces;
async function loadFlightPlaces(context) {
  if (flightPlaces) return flightPlaces;
  try {
    const res = await context.env.ASSETS.fetch(new URL("/data/flight-places.json", context.request.url));
    const data = res.ok ? await res.json() : [];
    flightPlaces = Array.isArray(data) ? data : [];
  } catch { flightPlaces = []; }
  return flightPlaces;
}

// Bot filter (4 Dec 2026). 22-25 Nov 2026 about 650 "clicks" reached the travel partners from ~90
// countries, 99% desktop, almost no real page visits: a crawler working through /go/ links. A click is
// only counted and sent to the (tracked) partner link when it comes from a page on this site.
//   bot        - a known bot / script / link-preview user agent, or none at all: sent to the homepage,
//                not counted, partner never sees it.
//   unverified - a browser-like request that did not come from one of our pages (no same-origin Referer
//                and no Sec-Fetch-Site: same-origin; e.g. a pasted /go/ link or a crawler): gets a small
//                "Continue" page; clicking it comes from our own page, so it then passes as a human.
//   human      - redirected and counted as before.
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|scrap|preview|monitor|uptime|pingdom|headless|phantom|puppeteer|playwright|selenium|python|curl|wget|httpclient|okhttp|axios|go-http|java\/|libwww|node-fetch|undici|facebookexternalhit|facebot|whatsapp|telegram|discord|skype|slack|lighthouse|gtmetrix|ahrefs|semrush|mj12|dotbot|bytespider|gptbot|claudebot|ccbot|petalbot|yandex|baidu|duckduck|bingpreview|googleother|feedfetcher/i;

export function classifyClick(request) {
  const h = request.headers;
  const ua = h.get("user-agent") || "";
  if (!ua.trim() || BOT_UA.test(ua)) return "bot";
  const origin = new URL(request.url).origin;
  const ref = h.get("referer") || "";
  const fromOurPage = ref === origin || ref.startsWith(origin + "/");
  if (fromOurPage || h.get("sec-fetch-site") === "same-origin") return "human";
  return "unverified";
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function continuePage(request) {
  const u = new URL(request.url);
  const href = escHtml(u.pathname + u.search);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Continue | SendFair</title><style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#fff;color:#14213d;margin:0;padding:48px 16px;text-align:center}a.btn{display:inline-block;background:#0b6e4f;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:600}p{max-width:420px;margin:0 auto 24px;line-height:1.5}</style></head><body><p>You are leaving SendFair for a partner's website.</p><a class="btn" href="${href}" rel="sponsored nofollow noopener">Continue</a><p style="margin-top:24px"><a href="/">Back to SendFair</a></p></body></html>`;
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
}

async function partnerRedirect(context, id, route) {
  const home = new URL("/", context.request.url).toString();
  let partners, receivers;
  try {
    const [pr, cr] = await Promise.all(["/data/partners.json", "/data/corridors.json"].map((p) => context.env.ASSETS.fetch(new URL(p, context.request.url))));
    if (!pr.ok || !cr.ok) return null;
    partners = await pr.json();
    receivers = (await cr.json()).receivers || [];
  } catch { return null; }
  const isSponsor = (partners.sponsors || []).some((x) => x.id === id);
  const isExtra = (((partners.travel || {}).extras) || []).some((x) => x.id === id);
  if (!TRAVEL_IDS.includes(id) && !isSponsor && !isExtra) return null;
  const q = new URL(context.request.url).searchParams;
  const m = /^(fly|build)-([a-z]+)$/.exec(route);
  const receiver = m && receivers.find((r) => r.id === m[2]);
  let target = null, safeRoute = "unknown";
  if (id === "flights") {
    // A country page counts the click as fly-<country>. Any other search, including a city that
    // is not one of the countries on the site, counts as "fly". The link still only opens Aviasales or Kiwi.
    const onCountry = m && m[1] === "fly" && receiver;
    const places = await loadFlightPlaces(context);
    target = flightTarget(partners, { origin: q.get("o") || "", dest: q.get("d") || "", route: onCountry ? route : "fly", depart: q.get("dep") || undefined, ret: q.has("ret") ? q.get("ret") : undefined, adults: q.get("pax") || "1", via: q.get("via") === "kiwi" ? "kiwi" : undefined, places });
    safeRoute = onCountry ? route : "fly";
  } else if (id === "esim" && m && m[1] === "fly" && receiver) {
    target = esimTarget(partners, { countryName: receiver.name, route, receiver: receiver.id });
    safeRoute = route;
  } else if (isExtra && m && m[1] === "fly" && receiver) {
    target = extraTarget(partners, id, receiver.id);
    safeRoute = route;
  } else if (isSponsor) {
    target = sponsorTarget(partners, id);
    const sp = partners.sponsors.find((x) => x.id === id);
    if (m && m[1] === "build" && (sp.countries || []).includes(m[2])) safeRoute = route;
    if (!target) target = new URL(m && m[1] === "build" ? `/cost-to-build/${m[2]}/` : "/cost-to-build/", context.request.url).toString();
  }
  if (!target) target = home;
  return { target, safeRoute };
}

export async function onRequestGet(context) {
  const kind = classifyClick(context.request);
  if (kind === "bot") {
    return new Response(null, { status: 302, headers: { location: new URL("/", context.request.url).toString(), "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
  }
  if (kind === "unverified") return continuePage(context.request);
  const id = String(context.params.provider || "");
  const route = new URL(context.request.url).searchParams.get("r") || "";
  let data;
  try { data = await siteData(context); } catch { return Response.redirect(new URL("/", context.request.url).toString(), 302); }
  const p = data.pmap[id];
  let target, safeRoute;
  if (p) {
    safeRoute = data.routes.has(route) ? route : "unknown";
    // Affiliate link first (it carries the commission tracking); otherwise the provider's own page for
    // this corridor when we know its address pattern; otherwise its homepage.
    target = p.affiliateUrl ? p.affiliateUrl.replace("{route}", encodeURIComponent(safeRoute))
      : (safeRoute !== "unknown" && fillRouteUrl(p.routeUrl, data.corridors, safeRoute)) || p.website;
  } else {
    const partner = await partnerRedirect(context, id, route);
    if (!partner) return Response.redirect(new URL("/", context.request.url).toString(), 302);
    ({ target, safeRoute } = partner);
  }

  const kv = context.env.SENDFAIR_KV;
  if (kv) {
    // One key per click (c:<day>:<route>:<id>:<random>), counted by listing in /api/stats. A shared
    // counter (read, add one, write) lost clicks when two landed at once; a unique key needs no read.
    // Days before this change are still stored as clicks:<day>:<route>:<id> totals and are still read.
    const day = new Date().toISOString().slice(0, 10);
    const key = `${CLICK_PREFIX}${day}:${safeRoute}:${id}:${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    context.waitUntil(kv.put(key, "1", { expirationTtl: 60 * 60 * 24 * 400 }).catch(() => {}));
  }
  return new Response(null, {
    status: 302,
    headers: { location: target, "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "strict-origin-when-cross-origin" }
  });
}
