// Shared helpers for SendFair's Cloudflare Pages Functions.
// Storage: a KV namespace bound as SENDFAIR_KV (Pages project > Settings > Functions > KV namespace bindings).
// Every function still works without it: clicks redirect without counting, reports answer "not switched on yet".

export const BUCKETS = { under1h: "Under 1 hour", sameday: "Same day", "1to2days": "1–2 days", longer: "Longer than 2 days" };

// Click keys: one KV key per click, c:<YYYY-MM-DD>:<route>:<id>:<random> (see functions/go/[provider].js).
// LEGACY_CLICK_PREFIX keys (clicks:<YYYY-MM-DD>:<route>:<id> = running total) hold the days before that change.
export const CLICK_PREFIX = "c:";
export const LEGACY_CLICK_PREFIX = "clicks:";

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", ...headers }
  });
}

export async function siteData(context) {
  const get = async (p) => {
    const res = await context.env.ASSETS.fetch(new URL(p, context.request.url));
    if (!res.ok) throw new Error(p);
    return res.json();
  };
  const [corridors, providers] = await Promise.all([get("/data/corridors.json"), get("/data/providers.json")]);
  const routes = new Set(corridors.senders.flatMap((s) => corridors.receivers.map((r) => `${s.id}-${r.id}`)));
  const pmap = Object.fromEntries(providers.providers.map((p) => [p.id, p]));
  return { routes, pmap, corridors };
}

// Fills a provider's routeUrl for one route, so "Go" opens that provider's page for the corridor
// (not its homepage). Placeholders: {scur} {rcur} (lower-case currencies), {scc} {rcc} (lower-case
// country codes; Europe uses de), {route}. Returns "" when the route or a placeholder is unknown.
export function fillRouteUrl(tpl, corridors, route) {
  if (!tpl || !corridors) return "";
  const [sid, ...rest] = String(route || "").split("-");
  const s = (corridors.senders || []).find((x) => x.id === sid);
  const r = (corridors.receivers || []).find((x) => x.id === rest.join("-"));
  if (!s || !r) return "";
  const scc = s.iso2 === "EU" ? "de" : String(s.iso2 || "").toLowerCase();
  const out = String(tpl)
    .replace(/\{scur\}/g, String(s.currency).toLowerCase()).replace(/\{rcur\}/g, String(r.currency).toLowerCase())
    .replace(/\{scc\}/g, scc).replace(/\{rcc\}/g, String(r.iso2 || "").toLowerCase())
    .replace(/\{route\}/g, encodeURIComponent(route));
  return /^https:\/\//.test(out) && !/[{}]/.test(out) ? out : "";
}

export function month(offset = 0, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return d.toISOString().slice(0, 7);
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Constant-time string compare for passwords and keys (no early exit on the first wrong character).
export function safeEqual(a, b) {
  const x = String(a || ""), y = String(b || "");
  let out = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) out |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return out === 0;
}
