// Edge renderer for the shareable result image: Satori (HTML/CSS → SVG) → resvg (SVG → PNG).
// The best/lowest providers come from the site's own rank() via og-model.js, so the card agrees with
// the page (feed merge, 36h/72h freshness, hand-lock). Cached at Cloudflare's edge per
// route + amount + size + quotes.updatedAt; all other query parameters are ignored.
// Satori is pinned to 0.32.0: from 0.33 it bundles HarfBuzz, whose Emscripten loader reads
// self.location.href and compiles WASM from bytes at runtime, neither of which Cloudflare Workers allows.
import satori, { init as initSatori } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import yogaWasm from "satori/yoga.wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import figtree400 from "./fonts/figtree-latin-400-normal.woff";
import figtree700 from "./fonts/figtree-latin-700-normal.woff";
import { resultCard } from "./og-result.mjs";
import { houseCard, houseModel, planModel } from "./og-house.mjs";
import { resultModel } from "./og-model.mjs";
import { loadData } from "./site-data.mjs";

// Start the WASM engines on the first image request (not at Worker start-up), once per isolate.
// resvg's initWasm may only succeed once; if start-up fails, the next request tries again.
let resvgReady = null, satoriStarted = false;
function ready() {
  if (!satoriStarted) { initSatori(yogaWasm); satoriStarted = true; }
  if (!resvgReady) resvgReady = initWasm(resvgWasm).catch((e) => { resvgReady = null; throw e; });
  return resvgReady;
}
const asBuf = (f) => (f instanceof Uint8Array ? f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) : f);
const FONTS = [
  { name: "Figtree", data: asBuf(figtree400), weight: 400 },
  { name: "Figtree", data: asBuf(figtree700), weight: 700 }
];

const CUR_SYM = { GBP: "£", USD: "$", EUR: "€", CAD: "C$", AUD: "A$" };
const MIN_AMOUNT = 10, MAX_AMOUNT = 1000000;

function money(n, cur) {
  const big = Math.abs(n) >= 1000;
  return cur + " " + n.toLocaleString("en", { minimumFractionDigits: big ? 0 : 2, maximumFractionDigits: big ? 0 : 2 });
}
function dateShort(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// GET /og/result.png?route=uk-nigeria&amount=250[&size=story]
export async function resultImage(request, env, ctx) {
  try {
    return await render(request, env, ctx);
  } catch (e) {
    console.error("og render failed", e && e.stack ? e.stack : String(e));
    return new Response("Image unavailable right now.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

async function render(request, env, ctx) {
  const u = new URL(request.url);
  const route = String(u.searchParams.get("route") || "").toLowerCase();
  const raw = Number(u.searchParams.get("amount"));
  const amount = Math.round(raw);
  const story = u.searchParams.get("size") === "story";
  if (!/^[a-z]+-[a-z]+$/.test(route) || !Number.isFinite(raw) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
    return new Response("Bad request", { status: 400 });
  }

  await ready();
  const data = await loadData(env, u.origin);

  // Cache key: route + rounded amount + size + the data's own update time. Nothing else is read.
  const quotesAt = (data.quotes && data.quotes.updatedAt) || "0";
  const cacheKey = new Request(`${u.origin}/og/result.png?route=${route}&amount=${amount}&size=${story ? "story" : "wide"}&v=${encodeURIComponent(quotesAt)}`);
  const hit = await caches.default.match(cacheKey);
  if (hit) return hit;

  const m = resultModel(data, route, amount, Date.now());
  if (!m) return new Response("No live data for that route and amount.", { status: 404 });

  const best = m.best, lowest = m.lowest, multi = m.fresh.length > 1 && lowest !== best;
  const delta = best.gets - lowest.gets;
  const pct = best.gets > 0 ? delta / best.gets : 0;
  const checked = (data.quotes && data.quotes.updatedAt) || best.q.checkedAt;
  const model = {
    amountLabel: (CUR_SYM[m.s.currency] || (m.s.currency + " ")) + amount,
    country: m.r.name,
    bestName: best.p.name,
    bestGets: money(best.gets, m.r.currency),
    delta: !multi ? "The best of the services we checked today" : pct < 0.005 ? "About the same as the lowest today" : `+${money(delta, m.r.currency)} more than the lowest`,
    date: dateShort(checked)
  };

  const W = story ? 1080 : 1200, H = story ? 1920 : 630;
  const svg = await satori(resultCard({ ...model, story }), { width: W, height: H, fonts: FONTS });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
  const res = new Response(png, {
    headers: {
      "Content-Type": "image/png",
      // Rate data is refreshed roughly every hour; the key already changes with the data.
      "Cache-Control": "public, max-age=1800, s-maxage=1800",
      "Access-Control-Allow-Origin": "*"
    }
  });
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
}

// GET /og/house.png?c=kenya[&b=3][&city=nairobi][&size=story]  — a standard house from data/house-cards.json
// GET /og/house.png?plan=<id>[&size=story]                         — a saved plan (KV plan:<id>)
// Without b, the picture lists the 1- to 5-bedroom totals for the country. Unknown values get 404, never a
// made-up figure: every number comes from this build's receipt or from the saved plan itself.
let CARDS = { at: 0, value: null };
async function houseCards(env, origin) {
  if (CARDS.value && Date.now() - CARDS.at < 60000) return CARDS.value;
  const r = await env.ASSETS.fetch(new Request(origin + "/data/house-cards.json"));
  const value = r.ok ? await r.json() : null;
  CARDS = { at: Date.now(), value };
  return value;
}
export async function houseImage(request, env, ctx) {
  try {
    return await renderHouse(request, env, ctx);
  } catch (e) {
    console.error("house image failed", e && e.stack ? e.stack : String(e));
    return new Response("Image unavailable right now.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
async function renderHouse(request, env, ctx) {
  const u = new URL(request.url);
  const story = u.searchParams.get("size") === "story";
  const planId = String(u.searchParams.get("plan") || "");
  const c = String(u.searchParams.get("c") || "").toLowerCase();
  const b = String(u.searchParams.get("b") || "");
  const city = String(u.searchParams.get("city") || "").toLowerCase();
  const bad = () => new Response("Bad request", { status: 400, headers: { "Cache-Control": "no-store" } });
  let model, key;
  if (planId) {
    if (!/^[a-z0-9]{6,16}$/.test(planId)) return bad();
    const day = new Date().toISOString().slice(0, 10);
    key = `${u.origin}/og/house.png?plan=${planId}&size=${story ? "story" : "wide"}&d=${day}`;
    const hit = await caches.default.match(new Request(key));
    if (hit) return hit;
    const raw = env.SENDFAIR_KV ? await env.SENDFAIR_KV.get("plan:" + planId) : null;
    if (!raw) return new Response("Plan not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
    let plan;
    try { plan = JSON.parse(raw); } catch { return new Response("Plan not found.", { status: 404 }); }
    const data = await loadData(env, u.origin);
    model = planModel(plan, data.midmarket && data.midmarket.rates, story);
  } else {
    if (!/^[a-z]{2,20}$/.test(c) || (b && !/^[1-5]$/.test(b)) || (city && !/^[a-z]{2,30}$/.test(city))) return bad();
    const cards = await houseCards(env, u.origin);
    if (!cards) return new Response("Image unavailable right now.", { status: 503, headers: { "Cache-Control": "no-store" } });
    key = `${u.origin}/og/house.png?c=${c}&b=${b}&city=${city}&size=${story ? "story" : "wide"}&v=${encodeURIComponent(cards.generatedAt || "0")}`;
    const hit = await caches.default.match(new Request(key));
    if (hit) return hit;
    model = houseModel(cards, { c, b, city, story });
  }
  if (!model) return new Response("No such house.", { status: 404, headers: { "Cache-Control": "no-store" } });
  await ready();
  const W = story ? 1080 : 1200, H = story ? 1920 : 630;
  const svg = await satori(houseCard(model), { width: W, height: H, fonts: FONTS });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
  const res = new Response(png, {
    headers: {
      "Content-Type": "image/png",
      // The totals move with the hourly rate update; the cache key already changes with each build.
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "Access-Control-Allow-Origin": "*"
    }
  });
  ctx.waitUntil(caches.default.put(new Request(key), res.clone()));
  return res;
}
