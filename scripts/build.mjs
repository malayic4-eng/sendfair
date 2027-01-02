// Builds the static site into dist/.
// Usage: node scripts/build.mjs [--demo] [--preview] [--out dist]
//   --demo     fills the site with clearly labelled example quotes (previews only, never deploy)
//   --preview  writes links as .../index.html and uses hosted fonts so the site works inside a file preview
import fs from "node:fs";
import { mergeScraped } from "./merge-scraped.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { buildReports, reportSummary } from "./report-data.mjs";
import { FR, t, moneyFr, dateFr, assertFrKeys, frGrammar, capFirst } from "./i18n.mjs";
import { mergeConfig as mergeQuoteCheckConfig, priceFor as quoteCheckPrice } from "../src/quote-check/config.mjs";
import { TRAVEL_IDS, sponsorsFor, flightTarget, esimTarget, extrasFor, extraTarget, tripDates } from "../src/partner-links.mjs";
import { historySummary } from "./rate-summary.mjs";
import { applyOverrides, sharedCurrencies } from "./feed-lib.mjs";
import { loadQuestions, questionPage, questionsIndex, relatedQuestions } from "./questions.mjs";
import { minifyJs, MINIFIED_JS } from "./minify-assets.mjs";
import { imgTag } from "../src/site-photos.mjs";
import { writeDataPages, loadMaterialsIndex } from "./data-pages.mjs";
import { loadGrowthData, writeGrowthPages, moreLinksFor, LAYOUTS, HOUSE_SIZE_COUNTRIES } from "./growth-pages.mjs";
import { writeNativePages } from "./native-pages.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const R = require(path.join(ROOT, "src/rank.js"));
const BC = require(path.join(ROOT, "src/build-cost.js"));
const args = process.argv.slice(2);
const DEMO = args.includes("--demo");
const PREVIEW = args.includes("--preview");
const OUT = path.resolve(ROOT, args.includes("--out") ? args[args.indexOf("--out") + 1] : "dist");
const NOW = Date.now();
// Website photos (data/site-photos.json, served by the Worker at /img/; see src/site-photos.mjs).
const SITE_PHOTOS = JSON.parse(fs.readFileSync(path.join(ROOT, "data/site-photos.json"), "utf8"));
const photoOf = (cid, kind) => ((SITE_PHOTOS.countries || {})[cid] || {})[kind] || null;
// A full-width photo at the top of a country page, with the place and the Unsplash credit.
function photoBanner(cid, kind) {
  const c = photoOf(cid, kind), p = c && SITE_PHOTOS.photos[c.id];
  if (!p) return "";
  return `<figure class="photo-banner">${imgTag(c.id, "wide", { alt: c.alt, sizes: "(min-width: 1040px) 960px, calc(100vw - 36px)", eager: true })}<figcaption>${esc(c.place)} · Photo: <a href="${esc(p.page)}" target="_blank" rel="noopener">Unsplash</a></figcaption></figure>`;
}
// The homepage step photos (SITE_PHOTOS.steps): a small picture on each of the three step cards, and a
// larger one beside steps 2 and 3 (and beside the headline on computers). Decorative, so empty alt where
// the text beside them already says what they show.
const stepPhoto = (k) => { const c = (SITE_PHOTOS.steps || {})[k]; return c && SITE_PHOTOS.photos[c.id] ? c : null; };
function chapterPhoto(k, cls = "") {
  const c = stepPhoto(k);
  if (!c) return "";
  const p = SITE_PHOTOS.photos[c.id];
  return `<figure class="ch-photo${cls ? " " + cls : ""}">${imgTag(c.id, "card", { alt: c.alt, sizes: "(min-width: 1120px) 440px, (min-width: 900px) 40vw, calc(100vw - 36px)" })}<figcaption>Photo: <a href="${esc(p.page)}" target="_blank" rel="noopener">Unsplash</a></figcaption></figure>`;
}
const rateText = (v) => Number(v).toLocaleString("en", { maximumFractionDigits: 4 });

function read(p) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")); }
  catch (e) { fail([`${p} is not valid JSON: ${e.message}`]); }
}
function fail(problems) {
  console.error("\nBuild stopped. Fix these and publish again:\n" + problems.map((p) => "  - " + p).join("\n") + "\n");
  process.exit(1);
}
function readOptional(p, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")); }
  catch { return fallback; }
}

const config = read("config.json");
const corridors = read("data/corridors.json");
const providersFile = read("data/providers.json");
let quotesFile = read("data/quotes.json");
let midmarket = read("data/midmarket.json");
if (!midmarket.rates || !Object.keys(midmarket.rates).length) fail(["data/midmarket.json is missing or has no rates"]);
const buildCosts = readOptional("data/build-costs.json", { countries: {}, houses: [], updated: "" });
const regionalFactors = readOptional("data/regional-factors.json", { countries: {} });
const questions = loadQuestions(path.join(ROOT, "data/questions.json"));
const partners = readOptional("data/partners.json", { travel: {}, origins: {}, airports: {}, sponsors: [] });
if (!buildCosts.countries || !Object.keys(buildCosts.countries).length) fail(["data/build-costs.json is missing or has no countries"]);
{
  const p = [], seen = new Set(), provIds = new Set((providersFile.providers || []).map((x) => x.id));
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  for (const sp of partners.sponsors || []) {
    const at = `data/partners.json sponsor "${sp.id || sp.name || "?"}"`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(sp.id || "")) p.push(`${at}: id must be lowercase letters, numbers and dashes`);
    if (seen.has(sp.id) || provIds.has(sp.id) || TRAVEL_IDS.includes(sp.id)) p.push(`${at}: id is already used`);
    seen.add(sp.id);
    for (const k of ["name", "category", "blurb"]) if (!sp[k]) p.push(`${at}: needs a ${k}`);
    if (!/^https:\/\//.test(sp.url || "")) p.push(`${at}: url must start with https://`);
    if (!isDate(sp.starts) || !isDate(sp.ends)) p.push(`${at}: starts and ends must be dates like 2026-12-01`);
    if (!(sp.countries || []).length) p.push(`${at}: needs at least one country`);
    for (const c of sp.countries || []) if (!buildCosts.countries[c]) p.push(`${at}: unknown country "${c}" (use the ids in data/build-costs.json)`);
    if ((sp.blurb || "").length > 220) p.push(`${at}: keep the blurb under 220 characters`);
  }
  for (const x of ((partners.travel || {}).extras || [])) { if (!/^[a-z0-9-]+$/.test(x.id || "") || !/^https:\/\//.test(x.url || "") || (x.wrap && (!/^https:\/\//.test(x.wrap) || !x.wrap.includes("{url}")))) p.push(`data/partners.json travel.extras "${x.id}" needs an id (a-z, 0-9, -), an https url and a wrap with {url}`); }
  for (const k of ["flightsWrap", "esimWrap"]) { const w = (partners.travel || {})[k]; if (w && (!/^https:\/\//.test(w) || !w.includes("{url}"))) p.push(`data/partners.json travel.${k} must start with https:// and contain {url}`); }
  if (p.length) fail(p);
}

// Quote Check. QUOTE_CHECK_ENABLED=true turns the public pages and calls-to-action on at build time.
// The Worker checks the same env var at runtime, so uploads and payments stay off until it is set there too.
const QC_CONFIG_FILE = read("config/quote-check.json");
const QC = mergeQuoteCheckConfig(QC_CONFIG_FILE);
const QC_ENV = process.env.QUOTE_CHECK_ENABLED;
const QC_ON = QC_ENV === "true" || QC_ENV === "1" || ((QC_ENV == null || QC_ENV === "") && QC.enabled === true);
const QC_TEST = process.env.QUOTE_CHECK_TEST_MODE === "true" || process.env.QUOTE_CHECK_TEST_MODE === "1" || ((process.env.QUOTE_CHECK_TEST_MODE == null || process.env.QUOTE_CHECK_TEST_MODE === "") && QC.payment.testMode === true);
const QC_SYNONYMS = read("data/quote-check/synonyms.json");
if (!QC.prices || !Object.keys(QC.prices).length) fail(["config/quote-check.json needs at least one price in prices"]);
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(buildCosts.updated || ""))) fail(["data/build-costs.json needs an updated date in YYYY-MM-DD form"]);
// Shown to people as "16 November 2026", never as a computer date (audit, 6 Dec 2026).
const BUILD_DATE = new Date(String(buildCosts.updated) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
// One price line's own check date. Lines not rechecked this month keep the date of the last full check.
const lineDate = (id, key) => new Date(BC.checkedOf(buildCosts, id, key) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// Kinds of service, used to compare ways of sending on the Gulf guide.
const METHOD = {
  exchange: { name: "Exchange house", short: "Exchange houses" },
  bank: { name: "Bank remittance service", short: "Bank remittance services" },
  wallet: { name: "Mobile wallet", short: "Mobile wallets" },
  app: { name: "International transfer app", short: "International apps" },
  network: { name: "Global cash network", short: "Global cash networks" }
};
const servesFrom = (p, sid) => !p.sendsFrom || p.sendsFrom.includes(sid);

// ---------- validation ----------
(function validate() {
  const p = [];
  if (!/^https:\/\//.test(config.siteUrl || "")) p.push("config.json: siteUrl must start with https://");
  const senders = corridors.senders || [], receivers = corridors.receivers || [];
  if (!senders.length || !receivers.length) p.push("data/corridors.json: needs senders and receivers");
  const ids = new Set();
  for (const pr of providersFile.providers || []) {
    if (!pr.id || !pr.name) p.push(`data/providers.json: every provider needs an id and a name (${JSON.stringify(pr)})`);
    if (ids.has(pr.id)) p.push(`data/providers.json: "${pr.id}" appears twice`);
    ids.add(pr.id);
    if (!/^https:\/\//.test(pr.website || "")) p.push(`data/providers.json: ${pr.id} website must start with https://`);
    if (pr.affiliateUrl && !/^https:\/\//.test(pr.affiliateUrl)) p.push(`data/providers.json: ${pr.id} affiliateUrl must start with https://`);
  }
  const senderIds = new Set(senders.map((x) => x.id));
  for (const x of senders) if (/-/.test(x.id)) p.push(`data/corridors.json: sender id "${x.id}" must not contain "-"`);
  for (const pr of providersFile.providers || []) {
    for (const sid of pr.sendsFrom || []) if (!senderIds.has(sid)) p.push(`data/providers.json: ${pr.id} sendsFrom has unknown country "${sid}"`);
    if (pr.type && !METHOD[pr.type]) p.push(`data/providers.json: ${pr.id} type must be one of ${Object.keys(METHOD).join(", ")}`);
    if (!/^[a-z]+$/.test(pr.id || "")) p.push(`data/providers.json: id "${pr.id}" must be lowercase letters only`);
  }
  const routes = new Set(senders.flatMap((s) => receivers.map((r) => `${s.id}-${r.id}`)));
  for (const [k, list] of Object.entries(quotesFile.quotes || {})) {
    if (!routes.has(k)) { p.push(`data/quotes.json: unknown route "${k}"`); continue; }
    if (!Array.isArray(list)) { p.push(`data/quotes.json: ${k} must be a list`); continue; }
    list.forEach((q, i) => {
      if (!ids.has(q.provider)) p.push(`data/quotes.json: ${k} #${i + 1} uses unknown provider "${q.provider}"`);
      if (!(Number(q.rate) > 0)) p.push(`data/quotes.json: ${k} ${q.provider} has no valid rate`);
      // An empty list means the provider's page or the feed didn't say how money is paid out: shown as
      // "Not stated" (feed quotes since 24 Nov 2026). Only unknown method names are errors.
      if (!Array.isArray(q.payout) || q.payout.some((m) => !R.LABEL[m])) p.push(`data/quotes.json: ${k} ${q.provider} payout must be a list of mobile, bank, cash (empty = not stated)`);
    });
  }
  if (p.length) fail(p);
})();

// Wise-based corrections for currencies where the free feed is off. Kept when older than 36 hours (marked
// stale; midmarket.rateAt keeps each currency's real time for "Market rate from"), dropped after 7 days.
try {
  const ov = JSON.parse(fs.readFileSync(path.join(ROOT, "data/mid-overrides.json"), "utf8"));
  if (applyOverrides(midmarket, ov, NOW).applied) {
    // The previous check's rates, for the "since yesterday" trend next to the market rate.
    if (ov.previous && ov.previous.rates) midmarket.previous = { updatedAt: ov.previous.updatedAt, rates: Object.assign({ USD: 1 }, ov.previous.rates) };
  }
} catch {}
// Trustpilot ratings (data/ratings.json) are attached to each provider.
const ratingsFile = readOptional("data/ratings.json", { ratings: {} });
for (const p of providersFile.providers) if (ratingsFile.ratings[p.id]) p.rating = { ...ratingsFile.ratings[p.id], source: ratingsFile.source || "Trustpilot", checkedAt: ratingsFile.checkedAt };
const providers = Object.fromEntries(providersFile.providers.map((x) => [x.id, x]));
// Daily history (data/history.json), written by scripts/record-history.mjs after each rate check.
const history = readOptional("data/history.json", { days: {} });
const routeNotes = readOptional("data/route-notes.json", { routes: {} }).routes || {};
// Monthly flight prices (scripts/fetch-fares.mjs, needs the Travelpayouts token); empty until then.
const fares = readOptional("data/fares.json", { pairs: {} });
// How often each service delivered the most on a route, from the daily history (last 30 days).
const winsFor = (k) => {
  const days = Object.keys(history.days || {}).sort().slice(-30).map((d) => (history.days[d] || {})[k]).filter((e) => e && (e.by || []).length);
  const n = {}; days.forEach((e) => e.by.forEach((id) => { n[id] = (n[id] || 0) + 1; }));
  return { days: days.length, wins: Object.entries(n).sort((a, b) => b[1] - a[1]) };
};
const histFor = (k) => Object.keys(history.days || {}).sort().map((d) => ({ d, ...(history.days[d][k] || {}) })).filter((x) => x.mid || x.best);
const esc = R.esc;
const plain = (s) => String(s).replace(/ /g, " ");
const site = config.siteUrl.replace(/\/$/, "");
const staleH = config.staleAfterHours || 36, hideH = config.hideAfterHours || 72;

// ---------- demo data (preview only, bannered on every page) ----------
let demoReports = null;
if (DEMO) {
  const rates = { USD: 1, GBP: 0.75, CAD: 1.39, AUD: 1.52, AED: 3.6725, SAR: 3.75, QAR: 3.64, KWD: 0.31, BHD: 0.376, OMR: 0.3845, NGN: 1460, GHS: 11.2, KES: 129.2, UGX: 3640, ZMW: 23.6 };
  midmarket = { base: "USD", updatedAt: new Date(NOW - 3 * 3600000).toISOString(), source: "Example figures", demo: true, rates };
  const pick = ["lemfi", "wise", "worldremit", "remitly", "sendwave", "taptapsend", "afriex", "nala", "westernunion", "mukuru"];
  const out = {}, coverage = {}, reps = {};
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const buckets = ["Under 1 hour", "Same day", "1–2 days"];
  for (const s of corridors.senders) {
    for (const r of corridors.receivers) {
      const k = `${s.id}-${r.id}`, mid = rates[r.currency] / rates[s.currency], ref = config.defaultAmounts[s.currency];
      const from = s.region === "gulf" ? providersFile.providers.filter((p) => servesFrom(p, s.id)).map((p) => p.id) : pick;
      const list = [], used = new Set(), n = Math.min(from.length, 4 + Math.floor(rnd() * 3));
      while (used.size < n) {
        const id = from[Math.floor(rnd() * from.length)];
        if (used.has(id)) continue;
        used.add(id);
        const age = rnd() < 0.1 ? 50 : rnd() < 0.05 ? 90 : rnd() * 10;
        const base = { provider: id, speed: rnd() < 0.7 ? "Minutes" : "Same day", refAmount: ref, checkedAt: new Date(NOW - age * 3600000).toISOString(), note: "" };
        const mk = (markup) => Number((mid * (1 - markup)).toFixed(mid >= 100 ? 2 : 4));
        if (id === "wise") {
          list.push({ ...base, rate: mk(0.001), feeFixed: 0.8, feePct: 1.4, payout: r.id === "nigeria" ? ["bank"] : ["bank", "mobile"] });
        } else if (id === "worldremit" && r.id !== "nigeria") {
          list.push({ ...base, variant: "Mobile money", rate: mk(0.02), feeFixed: 1.99, feePct: 0, payout: ["mobile"] });
          list.push({ ...base, variant: "Bank", rate: mk(0.028), feeFixed: 0.99, feePct: 0, payout: ["bank"] });
        } else {
          const fee = rnd() < 0.45 ? 0 : Math.round((0.99 + rnd() * 4) * 100) / 100;
          const payout = r.id === "nigeria" ? ["bank", ...(rnd() < 0.4 ? ["mobile"] : [])] : ["mobile", ...(rnd() < 0.6 ? ["bank"] : []), ...(rnd() < 0.25 ? ["cash"] : [])];
          list.push({ ...base, rate: mk(0.004 + rnd() * 0.04), feeFixed: fee, feePct: 0, payout });
        }
      }
      out[k] = list;
      coverage[k] = [...used];
      reps[k] = Object.fromEntries([...used].slice(0, 3).map((id) => [id, { n: 3 + Math.floor(rnd() * 20), typical: buckets[Math.floor(rnd() * 3)] }]));
    }
  }
  quotesFile = { updatedAt: new Date(NOW - 2 * 3600000).toISOString(), coverage, quotes: out };
  demoReports = { routes: reps };
}
// Quotes read straight from providers' own sites (WorldRemit, extra providers, Remitly/Sendwave).
mergeScraped(quotesFile, ROOT);
const quotes = quotesFile.quotes || {};
const payoutMethods = readOptional("data/payout-methods.json", { providers: {} });
for (const [route, list] of Object.entries(quotes)) {
  const recv = route.split("-").slice(1).join("-");
  for (const q of list || []) {
    if ((q.payout || []).length) continue;
    const known = ((payoutMethods.providers || {})[q.provider] || {})[recv] || [];
    if (known.length) q.payout = [...known];
  }
}
const isAutoQ = (q) => q.source === "wise-feed" || q.source === "partner-feed" || q.source === "worldremit" || q.source === "scrape" || q.feed === true || /^Updated automatically|^From .+ partner feed/.test(q.note || "");
const handCheckedRoutes = Object.entries(quotes).filter(([, list]) => (list || []).some((q) => !isAutoQ(q))).length;
const wiseFeedData = readOptional("data/wise-feed.json", { routes: {} });
const gitDate = (() => { try { return require("child_process").execSync("git log -1 --format=%cs -- scripts/build.mjs config.json", { cwd: ROOT }).toString().trim().slice(0, 10); } catch { return ""; } })();
const guideByUrl = {};
for (const a of (readOptional("data/guides.json", { articles: [] }).articles || [])) guideByUrl[`guides/${a.pillar}/${a.slug}/`] = a;

// Newest date (YYYY-MM-DD) among the quotes, and Wise-feed rows, that match a filter on (route key, provider id).
function newestDate(match) {
  let best = "";
  for (const [k, list] of Object.entries(quotes)) for (const q of list || []) if (q.checkedAt && match(k, q.provider) && q.checkedAt > best) best = q.checkedAt;
  for (const [k, provs] of Object.entries(wiseFeedData.routes || {})) for (const [id, f] of Object.entries(provs || {})) if (f && f.collected && match(k, id) && f.collected > best) best = f.collected;
  return best.slice(0, 10);
}
const senderById = Object.fromEntries(corridors.senders.map((x) => [x.id, x]));
const receiverById = Object.fromEntries(corridors.receivers.map((x) => [x.id, x]));
const GROWTH = loadGrowthData(ROOT);
const routeParts = (k) => { const [sid, rid] = k.split("-"); return { s: senderById[sid], r: receiverById[rid] }; };
const midDate = String((midmarket && midmarket.updatedAt) || "").slice(0, 10);
const later = (a, b) => (a > b ? a : b);
const fallbackDate = String(quotesFile.updatedAt || "").slice(0, 10);

function lastmodFor(u) {
  const seg = u.replace(/\/$/, "").split("/");
  if (seg[0] === "send-money" && seg[1]) {
    const key = seg[1].replace("-to-", "-");
    return newestDate((k) => k === key) || fallbackDate;
  }
  if (seg[0] === "send-money-to" && seg[1]) return newestDate((k) => k.endsWith("-" + seg[1])) || fallbackDate;
  if (seg[0] === "providers" && seg[1]) return newestDate((k, id) => id === seg[1]) || fallbackDate;
  if (seg[0] === "compare" && seg[1]) {
    const [a, b] = seg[1].split("-vs-");
    if (seg[2]) { const key = seg[2].replace("-to-", "-"); return newestDate((k, id) => k === key && (id === a || id === b)) || fallbackDate; }
    return newestDate((k, id) => id === a || id === b) || fallbackDate;
  }
  if (seg[0] === "rates" && seg[1]) {
    const [sc, rc] = seg[1].toUpperCase().split("-TO-");
    const d = newestDate((k) => { const p = routeParts(k); return p.s && p.r && p.s.currency === sc && p.r.currency === rc; });
    return later(d, midDate) || fallbackDate;
  }
  if (seg[0] === "cost-to-build" || (seg[0] === "fr" && seg[1] === "cost-to-build")) {
    const id = seg[0] === "fr" ? seg[2] : seg[1];
    const c = id && (buildCosts.countries || {})[id];
    return String((c && c.updated) || buildCosts.updated || gitDate || "").slice(0, 10);
  }
  if (seg[0] === "guides") {
    const g = guideByUrl[u];
    return String((g && g.updated) || gitDate || "").slice(0, 10);
  }
  return gitDate;
}
const coverage = quotesFile.coverage || {};

// ---------- helpers ----------
const slug = (s, r) => `${s.id}-to-${r.id}`;
const corridorPath = (s, r) => `send-money/${slug(s, r)}/`;
const link = (prefix, p) => { const out = PREVIEW ? prefix + (p === "" ? "index.html" : p.endsWith("/") ? p + "index.html" : p) : prefix + p; return out === "" ? (PREVIEW ? "index.html" : "/") : out; };
const hrefFor = (prefix) => (p, k) => (config.trackClicks && !DEMO ? `${prefix}go/${encodeURIComponent(p.id)}?r=${encodeURIComponent(k)}` : (p.affiliateUrl || p.website).replace("{route}", k));
const hasOg = fs.existsSync(path.join(ROOT, "src/og"));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const MONTH_SHORT = new Date(NOW).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
function routeTitle(s, r, top) {
  const from = s.short, name = r.name, sc = s.currency, rc = r.currency;
  if (sc === rc) {
    const t = `Send money from ${from} to ${name}: compare ${sc} transfer services`;
    return t.length <= 60 ? t : `Send money from ${from} to ${name}: ${sc} transfers`;
  }
  // Month in the title tells searchers the ranking is current (Search Console click-through).
  if (top) for (const t of [`Send money from ${from} to ${name}: best rate (${MONTH_SHORT})`, `${from} to ${name} money transfer: best rate (${MONTH_SHORT})`]) if (t.length <= 60) return t;
  let t = top
    ? `Send money from ${from} to ${name}: best ${sc} to ${rc} rate today`
    : `Send money from ${from} to ${name}: compare ${sc} to ${rc} transfer services`;
  if (t.length <= 60) return t;
  t = top
    ? `Send money from ${from} to ${name}: ${sc} to ${rc} rates`
    : `Send money from ${from} to ${name}: ${sc} to ${rc} rates`;
  if (t.length <= 60) return t;
  return top ? `${from} to ${name} transfers: best ${sc} rate today` : `${from} to ${name}: ${sc} to ${rc} rates`;
}
function guideDescription(a) {
  const strip = (t) => String(t || "").replace(/<[^>]+>/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]+/g, "").replace(/\s+/g, " ").trim();
  const sentencesOf = (t) => (t.match(/.+?[.!?]+(?=\s|$)/g) || []).map((x) => x.trim());
  const fit = (t, min) => { let out = ""; for (const sen of sentencesOf(t)) { const next = out ? out + " " + sen : sen; if (next.length > 155) break; out = next; } return out.length >= min ? out : ""; };
  const lead = [a.seoDescription, a.description, a.lede].map(strip).filter(Boolean);
  const body = [];
  for (const sec of a.sections || []) for (const p of sec.paragraphs || []) body.push(strip(p));
  // 1. The page's own summary, if it already fits.
  // Bing flags descriptions much under 150 characters as too short, so a summary needs 120+.
  for (const t of lead) if (t.length >= 120 && t.length <= 155) return t;
  // 2. Whole sentences from the summary.
  for (const t of lead) { const out = fit(t, 120); if (out) return out; }
  // 3. A shorter summary: it describes the whole page, which a sentence from the middle of the body does not.
  for (const t of lead) { const out = fit(t, 90); if (out) return out; }
  // 4. Whole sentences from the article body.
  for (const t of body) { const out = fit(t, 110); if (out) return out; }
  return clip(lead[0] || body[0] || "", 155);
}
// Days (last 30 of history.json) on which a provider gave the most on the given routes.
const HIST_DAYS = () => Object.keys(history.days || {}).sort().slice(-30);
function bestDays(id, keys) { let n = 0; for (const d of HIST_DAYS()) for (const k of keys) { const h = (history.days[d] || {})[k]; if (h && (h.by || []).includes(id)) n++; } return n; }
function compareTitle(A, B) {
  for (const t of [`${A.name} vs ${B.name} (${MONTH_SHORT}): who sends more to Africa?`, `${A.name} vs ${B.name} (${MONTH_SHORT}): which is cheaper?`]) if (t.length <= 60) return t;
  const t = `${A.name} vs ${B.name}: who sends more money to Africa?`;
  return t.length <= 60 ? t : `${A.name} vs ${B.name}: who delivers more to Africa?`;
}

// Logo: the "App Tile". Indigo rounded square, marigold S, and an F whose top bar ends in an arrow (money on its way).
const tile = (fill, ring, size) => `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><rect x="1" y="1" width="62" height="62" rx="16" fill="${fill}"/><rect x="4.5" y="4.5" width="55" height="55" rx="13" fill="none" stroke="#f6b52b" stroke-width="${ring}" opacity=".7"/><g transform="translate(32 32) scale(1.05) translate(-32 -32)" fill="#f6b52b"><path transform="translate(15.52 42.2) scale(.0275 -.0275)" d="M318 -14Q251 -14 199 0Q147 13 110 40Q73 67 54 107Q34 146 32 197L177 239Q180 195 199 167Q219 139 252 125Q285 112 326 112Q363 112 389 121Q416 130 430 145Q444 161 444 179Q444 202 425 217Q407 232 374 243Q342 253 300 264Q253 276 207 290Q161 304 124 326Q87 349 64 384Q42 419 42 472Q42 535 74 580Q105 625 164 649Q224 674 306 674Q389 674 450 648Q511 623 544 575Q577 528 576 463L430 429Q430 458 422 481Q413 503 397 518Q382 534 358 541Q334 549 303 549Q268 549 244 541Q220 532 208 518Q196 504 196 485Q196 462 215 448Q233 433 267 422Q300 412 342 401Q385 391 430 377Q475 363 513 340Q552 318 576 281Q599 243 599 186Q599 123 566 78Q533 33 470 10Q407 -14 318 -14Z"/><path d="M33.2 22.2h11.2v-2.7l5.6 4.8-5.6 4.8v-2.7h-6.6v3.6h5.6v4.2h-5.6v8.1h-4.6z"/></g></svg>`;
const logo = tile("#111853", 1.1, 34);
const wallet = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><rect x="4" y="8" width="16" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="16" cy="13.5" r="1.4" fill="currentColor"/></svg>`;
const fbIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M13.5 21v-7.1h2.4l.4-2.9h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2.1-.1-2.1 0-3.5 1.3-3.5 3.6V11H8.4v2.9h2.4V21h2.7z"/></svg>`;
const igIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="12" cy="12" r="4"/><circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/></svg>`;
const ttIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.6 3h-3.1v12.3a2.7 2.7 0 1 1-2.7-2.7c.3 0 .5 0 .8.1V9.5a5.9 5.9 0 1 0 5 5.8V9.1a7.4 7.4 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-4.3-4.4z"/></svg>`;
const ytIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3L10 15z"/></svg>`;
const socialProfiles = [
  config.facebookUrl ? { name: "Facebook", url: config.facebookUrl, icon: fbIcon } : null,
  config.instagramUrl ? { name: "Instagram", url: config.instagramUrl, icon: igIcon } : null,
  config.tiktokUrl ? { name: "TikTok", url: config.tiktokUrl, icon: ttIcon } : null,
  config.youtubeUrl ? { name: "YouTube", url: config.youtubeUrl, icon: ytIcon } : null
].filter(Boolean);
const waIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.6a8.5 8.5 0 0 1-12.6 7.5L3 21l1.9-5.4A8.5 8.5 0 1 1 21 11.6z"/><path d="M8.6 8.9c.2-.5.5-.5.8-.5h.5c.2 0 .4 0 .5.4l.6 1.5c.1.2 0 .4-.1.6l-.4.5c-.1.1-.2.3 0 .6.5.9 1.3 1.6 2.2 2.1.3.2.5.1.6 0l.5-.5c.2-.2.3-.2.6-.1l1.5.7c.3.2.4.3.4.5v.5c0 .4-.2.7-.6.9-.5.3-1.1.4-1.7.2-1.9-.5-3.7-2.1-4.8-4.1-.4-.7-.6-1.4-.4-2 .1-.3.2-.5.3-.8z" fill="currentColor" stroke="none"/></svg>`;
const footerSocials = [...socialProfiles, ...(config.whatsappChannelUrl ? [{ name: "WhatsApp", url: config.whatsappChannelUrl, icon: waIcon }] : [])];

const SHARED_CUR = sharedCurrencies(corridors);
function routeContext(s, r, prefix, amount) {
  const k = `${s.id}-${r.id}`;
  const mid = R.midRate(midmarket, s.currency, r.currency);
  const list = quotes[k] || [];
  const rows = R.rank({ list, providers, amount, payout: "all", mid, now: NOW, staleH, hideH, feed: wiseFeedData.routes[k], feedTiers: (wiseFeedData.tiers || {})[k], country: r.iso2, sharedCurrency: SHARED_CUR.has(r.currency), refAmount: config.defaultAmounts[s.currency] });
  const cov = coverage[k] && coverage[k].length ? coverage[k] : Object.keys(providers).filter((id) => servesFrom(providers[id], s.id));
  return {
    s, r, key: k, amount, payout: "all", mid, rows, allRows: rows, hist: histFor(k), now: NOW, midPrev: midmarket.previous ? R.midRate(midmarket.previous, s.currency, r.currency) : null, midPrevAt: midmarket.previous && midmarket.previous.updatedAt, timeStyle: "absolute", anyQuotes: list.length > 0, reports: demoReports ? demoReports.routes[k] : {},
    hrefFor: hrefFor(prefix), disclosureHref: link(prefix, "disclosure/"), checkList: cov.map((id) => providers[id]).filter(Boolean),
    avgPct: config.regionalAverageCost.percent, avgLabel: config.regionalAverageCost.label, ssa: !!(R.SSA && R.SSA[r.id]),
    midUpdated: R.midAt(midmarket, s.currency, r.currency), quotesUpdated: quotesFile.updatedAt,
    feed: wiseFeedData.routes[k], feedTiers: (wiseFeedData.tiers || {})[k], country: r.iso2, sharedCurrency: SHARED_CUR.has(r.currency), refAmount: config.defaultAmounts[s.currency]
  };
}

function validateJsonLd(items) {
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("JSON-LD item must be an object: " + JSON.stringify(item).slice(0, 120));
    if (!item["@type"]) throw new Error("JSON-LD item has no @type: " + JSON.stringify(item).slice(0, 120));
    JSON.stringify(item);
  }
}
function jsonldGraph(items) {
  const list = (items || []).filter(Boolean);
  validateJsonLd(list);
  if (!list.length) return "";
  const graph = list.map((item) => { const { "@context": _ctx, ...rest } = item; return rest; });
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>`;
}
// Pruned page families (owner's choice, 23 Dec 2026, after the visits audit). Google showed SendFair about
// 1,000 times a day until 26 Nov 2026, then about 20 a day, right after its November core update hit sites
// with large sets of templated pages. These families were already hidden ("noindex") and left out of the
// sitemap, but they were still built and linked, so Google kept spending its visits on ~1,350 pages it
// could not show. They are no longer built at all; the Worker sends their old addresses to the closest
// page that exists (src/gone-redirects.mjs). Set a family back to false to build it again.
//   amountPages: /send-money/<route>/<amount>/ (459) -> the route page with ?amount=
//   compare: /compare/<a>-vs-<b>/ and /compare/<a>-vs-<b>/<route>/ (797) -> route page / provider review
//   monthlyGuides: /guides/best-way-to-send-money/<route>/ (43) -> the route page
//   questions: /questions/<slug>/ (55) -> the route, house cost or guides page
const PRUNE = { amountPages: true, compare: true, monthlyGuides: true, questions: true };
function head({ title, description, canonical, prefix, jsonld = [], noindex = false, og = "home", ogType = "website", alternates = [], extraCss = [] }) {
  // AdSense's ad script loads only after the visitor accepts optional cookies (see src/app.js), so the
  // reviewer can't see it. This meta tag (no script, no cookies) lets AdSense verify the site is ours.
  const ads = config.adsenseClient && !DEMO ? `<meta name="google-adsense-account" content="${esc(config.adsenseClient)}">` : "";
  const cfa = config.cfAnalyticsToken && !DEMO ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${esc(config.cfAnalyticsToken)}"}'></script>` : "";
  // Impact (affiliate network, used by Remitly and others): site verification and link tracking.
  const impact = ""; // Impact now loads only after the visitor accepts optional cookies (see src/app.js).
  const fonts = PREVIEW
    ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&family=Figtree:wght@300..900&display=swap">`
    : `<link rel="preload" href="${prefix}assets/fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${prefix}assets/fonts/bricolage-grotesque-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${FONTS_INLINE.replace(/url\("fonts\//g, `url("${prefix}assets/fonts/`)}</style>`;
  // A path such as "/og/house.png?c=kenya&b=3" is a picture drawn by the Worker (src/og-worker.js).
  const ogPath = typeof og === "string" && og.startsWith("/og/") ? og : "";
  if (hasOg && !ogPath && !fs.existsSync(path.join(ROOT, "src/og", og + ".png"))) og = "home";
  // home.png shows the house calculator (the homepage since 24 Dec 2026); money pages keep the
  // transfer-comparison picture, so a shared link shows what the page is about.
  if (og === "home" && /^(fr\/)?(send-money-to|send-money|rates|reports|providers|compare|methodology|disclosure|embed|guides\/send-money|send-money-home-for-christmas)\//.test(canonical || "")) og = "money";
  const ogImg = hasOg ? `<meta property="og:image" content="${esc(ogPath ? site + ogPath : `${site}/og/${og}.png`)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`;
  description = clip(description, 158);
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${PREVIEW ? '<meta name="claude:viewport-fit-sides" content="cover">' : ""}
${noindex === "follow" && !DEMO ? '<meta name="robots" content="noindex, follow">' : noindex || DEMO ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">'}
${canonical != null ? `<link rel="canonical" href="${site}/${canonical}">` : ""}
${alternates.map((a) => `<link rel="alternate" hreflang="${esc(a.lang)}" href="${esc(a.href)}">`).join("\n")}
<meta property="og:site_name" content="${esc(config.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${esc(ogType)}">
${canonical != null ? `<meta property="og:url" content="${site}/${canonical}">` : ""}
${ogImg}
<meta name="color-scheme" content="light"><meta name="theme-color" content="#ffffff">
<link rel="icon" href="${prefix}favicon.svg" type="image/svg+xml">
<link rel="icon" href="${prefix}favicon-48.png" sizes="48x48" type="image/png">
<link rel="icon" href="${prefix}icon-192.png" sizes="192x192" type="image/png">
<link rel="shortcut icon" href="${prefix}favicon.ico">
<link rel="apple-touch-icon" href="${prefix}apple-touch-icon.png"><link rel="manifest" href="${prefix}manifest.webmanifest">
${fonts}
<link rel="stylesheet" href="${prefix}assets/style.css?v=${V.css}">
${extraCss.map((f) => `<link rel="stylesheet" href="${prefix}assets/${f}?v=${V[f === "quote-check.css" ? "qccss" : f.replace(".css", "")] || ""}">`).join("\n")}
${jsonldGraph(jsonld)}
${config.googleSiteVerification ? `<meta name="google-site-verification" content="${esc(config.googleSiteVerification)}">` : ""}
${config.bingSiteVerification ? `<meta name="msvalidate.01" content="${esc(config.bingSiteVerification)}">` : ""}
${ads}${cfa}${impact}`;
}

// Cut a description to fit search results: at a sentence end if one is close, else at a word, with an ellipsis.
// First candidate that fits a search result without being cut off; otherwise the shortest, clipped.
// Whole sentences from the start of t, up to max characters. A dot inside a number ("35.4") is not a sentence end.
function sentencesUpTo(t, max) {
  let out = "";
  for (const sen of (String(t || "").match(/.+?[.!?]+(?=\s|$)/g) || []).map((x) => x.trim())) {
    const next = out ? out + " " + sen : sen;
    if (next.length > max) break;
    out = next;
  }
  return out;
}
// First candidate that fits; else the longest whole-sentence start of a candidate (110+ characters); else the shortest, clipped.
function fitDescription(list, max = 158) {
  for (const t of list) {
    if (t.length <= max) return t;
    const start = sentencesUpTo(t, max);
    if (start.length >= 110) return start;
  }
  return clip(list.reduce((a, b) => (b.length < a.length ? b : a)), max);
}
function clip(t, max) {
  t = String(t || "");
  if (t.length <= max) return t;
  const cut = t.slice(0, max), dot = cut.lastIndexOf(". ");
  if (dot > max * 0.6) return cut.slice(0, dot + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}
// First title candidate that fits a search result; otherwise the shortest one (the head clips nothing).
function fitTitle(list, max = 60) {
  const ok = list.find((t) => t.length <= max);
  return ok || list.reduce((a, b) => (b.length < a.length ? b : a));
}

function header(prefix, lang, alternates = []) {
  const fr = lang === "fr", sw = lang === "sw", ar = lang === "ar";
  const alt = (alternates || []).find((a) => a.lang === (lang === "en" ? "fr" : "en"));
  const altHref = alt ? link(prefix, alt.lang === "en" ? "" : alt.lang === "fr" ? "fr/" : alt.lang === "sw" ? "sw/" : alt.lang === "ar" ? "ar/" : "") : "";
  const altLink = alt ? `<a class="lang-switch" href="${esc(altHref)}" hreflang="${alt.lang}" lang="${alt.lang}">${lang === "en" ? "Français" : "English"}</a>` : "";
  const L = fr ? {
    allRoutes: t("nav.allRoutes"), buildHouse: t("nav.buildHouse"), guides: t("nav.guides"), search: t("nav.search"),
    embed: t("nav.embed"), howWeRank: t("nav.howWeRank"), about: t("nav.about"), language: t("nav.language"),
    translateNote: t("nav.translateNote"), privacy: t("nav.privacy")
  } : sw ? {
    allRoutes: "Tuma pesa", buildHouse: "Jenga nyumba", guides: "Miongozo", search: "Tafuta",
    embed: "Vifaa vya bure kwa tovuti yako", howWeRank: "Jinsi tunavyopanga", about: "Kuhusu", language: "Lugha",
    translateNote: "Tafsiri ya mashine na Google. Kiasi na majina ya huduma hubaki kama yalivyo.", privacy: "Faragha"
  } : ar ? {
    allRoutes: "أرسل مالاً", buildHouse: "ابنِ بيتاً", guides: "أدلة", search: "بحث",
    embed: "أدوات مجانية لموقعك", howWeRank: "كيف نرتّب", about: "من نحن", language: "اللغة",
    translateNote: "ترجمة آلية من Google. المبالغ وأسماء الخدمات تبقى كما هي.", privacy: "الخصوصية"
  } : {
    allRoutes: "Send money", buildHouse: "Build a house", guides: "Guides", search: "Search",
    embed: "Free widgets for your site", howWeRank: "How we rank", about: "About", language: "Language",
    translateNote: "Native pages exist in French, Kiswahili and Arabic. Other languages use Google Translate. Amounts and service names stay as they are.", privacy: "Privacy"
  };
  const native = `<nav class="lang-native" aria-label="${L.language}"><a href="${link(prefix, "")}" hreflang="en" lang="en">English</a><a href="${link(prefix, "fr/")}" hreflang="fr" lang="fr">Français</a><a href="${link(prefix, "sw/")}" hreflang="sw" lang="sw">Kiswahili</a><a href="${link(prefix, "ar/")}" hreflang="ar" lang="ar">العربية</a></nav>`;
  const home = lang === "fr" ? "fr/" : lang === "sw" ? "sw/" : lang === "ar" ? "ar/" : "";
  const buildHref = lang === "fr" ? "fr/cost-to-build/" : lang === "sw" ? "sw/cost-to-build/" : lang === "ar" ? "ar/cost-to-build/" : "cost-to-build/";
  const sendHref = lang === "fr" ? "fr/send-money-to/" : lang === "sw" ? "sw/tuma-pesa/kenya/" : lang === "ar" ? "ar/send-money-to/" : "send-money-to/";
  return `${DEMO ? `<div class="demo-banner"><div class="wrap"><strong>Preview with example figures.</strong> These rates are made up to show how the site works. The live site shows only quotes checked by hand.</div></div>` : ""}
<header class="site-header"><div class="wrap">
<a class="brand" href="${link(prefix, home)}">${logo}<span>SendFair</span></a>
<nav class="site-nav" aria-label="${fr ? "Navigation principale" : sw ? "Urambazaji" : ar ? "التنقل" : "Main"}"><a href="${link(prefix, buildHref)}">${L.buildHouse}</a><a href="${link(prefix, sendHref)}">${L.allRoutes}</a><a href="${link(prefix, "flying-home/")}">${fr ? "Réserver un vol" : sw ? "Weka ndege" : ar ? "احجز رحلة" : "Book a flight"}</a><a href="${link(prefix, "guides/")}">${L.guides}</a><a href="${link(prefix, "search/")}">${L.search}</a><a href="${link(prefix, "about/")}">${L.about}</a>${altLink}<button type="button" class="lang-btn" id="sf-lang" aria-expanded="false" aria-controls="sf-lang-box" title="${fr ? "Traduire cette page" : "Translate this page"}"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3C9.5 5.6 8.2 8.6 8.2 12s1.3 6.4 3.8 9" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="lang-txt">${L.language}</span></button></nav>
</div><div class="lang-box" id="sf-lang-box" hidden><div class="wrap">${native}<div id="google_translate_element"></div><p class="lang-note">${L.translateNote} <a href="${link(prefix, "privacy/")}">${L.privacy}</a></p></div></div></header>`;
}

function footer(prefix, lang) {
  const fr = lang === "fr", sw = lang === "sw", ar = lang === "ar";
  const L = fr ? {
    sendTo: t("footer.sendTo"), popularRoutes: t("footer.popularRoutes"), allCountries: t("footer.allCountries"), allRoutes: t("footer.allRoutes"), rateAlerts: t("footer.rateAlerts"), services: t("footer.services"), exchangeRates: t("footer.exchangeRates"),
    buildHouse: t("footer.buildHouse"), sameHouse: t("footer.sameHouse"), materialPrices: t("footer.materialPrices"), whatReceipt: t("footer.whatReceipt"),
    search: t("footer.search"), allPages: t("footer.allPages"), costIndex: t("footer.costIndex"), guides: t("footer.guides"),
    costToBuild: t("footer.costToBuild"), fromGulf: t("footer.fromGulf"), about: t("footer.about"), contact: t("footer.contact"),
    howRank: t("footer.howRank"), howMakeMoney: t("footer.howMakeMoney"), privacy: t("footer.privacy"), terms: t("footer.terms"),
    cookies: t("footer.cookies"), accessibility: t("footer.accessibility"), embed: t("nav.embed"), cookieSettings: t("footer.cookieSettings"), install: t("footer.install"),
    disclaimer: t("footer.disclaimer"), ratesBy: t("footer.ratesBy"),
    copyright: t("footer.copyright", { legal: config.legalName || config.businessName || config.siteName, email: config.contactEmail })
  } : sw ? {
    sendTo: "Tuma pesa", popularRoutes: "Njia maarufu", allCountries: "Nchi zote", allRoutes: "Njia zote", rateAlerts: "Tahadhari za viwango", services: "Huduma", exchangeRates: "Viwango vya ubadilishaji",
    buildHouse: "Jenga nyumba", sameHouse: "Nyumba ile ile, kila nchi", materialPrices: "Bei za vifaa", whatReceipt: "Risiti inapiga bei gani",
    search: "Tafuta", allPages: "Kurasa zote", costIndex: "Kielezo cha gharama", guides: "Miongozo",
    costToBuild: "Gharama ya kujenga nyumba", fromGulf: "Kutuma kutoka Ghuba", about: "Kuhusu", contact: "Mawasiliano",
    howRank: "Jinsi tunavyopanga", howMakeMoney: "Jinsi tunavyopata pesa", privacy: "Faragha", terms: "Masharti",
    cookies: "Vidakuzi", accessibility: "Ufikivu", embed: "Vifaa vya bure kwa tovuti yako", cookieSettings: "Mipangilio ya vidakuzi", install: "Ongeza SendFair kwenye skrini ya nyumbani",
    disclaimer: "SendFair inalinganisha huduma za kutuma pesa na kukadiria gharama ya kujenga nyumba nyumbani. Hatutumi, kushikilia wala kubadilisha pesa, wala hatujengi nyumba. Viwango hubadilika siku nzima; thibitisha kiasi cha mwisho kwenye skrini ya mtoa huduma kabla ya kulipa.",
    ratesBy: "Viwango vya soko kutoka",
    copyright: `\u00a9 ${new Date(NOW).getUTCFullYear()} ${config.siteName}${(config.legalName || config.businessName) ? `, huduma ya ${esc(config.legalName || config.businessName)}` : ""}. Inaendeshwa kutoka Nairobi. Mawasiliano: <span class="email">${esc(config.contactEmail)}</span>`
  } : ar ? {
    sendTo: "أرسل مالاً", popularRoutes: "مسارات شائعة", allCountries: "كل الدول", allRoutes: "كل المسارات", rateAlerts: "تنبيهات الأسعار", services: "الخدمات", exchangeRates: "أسعار الصرف",
    buildHouse: "ابنِ بيتاً", sameHouse: "البيت نفسه في كل دولة", materialPrices: "أسعار المواد", whatReceipt: "ما الذي تسعّره القائمة",
    search: "بحث", allPages: "كل الصفحات", costIndex: "مؤشر تكلفة التحويل", guides: "أدلة",
    costToBuild: "تكلفة بناء بيت", fromGulf: "الإرسال من الخليج", about: "من نحن", contact: "اتصل",
    howRank: "كيف نرتّب", howMakeMoney: "كيف نكسب المال", privacy: "الخصوصية", terms: "الشروط",
    cookies: "ملفات الارتباط", accessibility: "إمكانية الوصول", embed: "أدوات مجانية لموقعك", cookieSettings: "إعدادات ملفات الارتباط", install: "أضف SendFair إلى الشاشة الرئيسية",
    disclaimer: "تقارن SendFair خدمات تحويل الأموال وتقدّر تكلفة بناء بيت في الوطن. نحن لا نرسل المال ولا نحتفظ به ولا نصرفه، ولا نبني البيت. الأسعار تتغير خلال اليوم؛ أكّد المبلغ النهائي على شاشة الشركة قبل الدفع.",
    ratesBy: "أسعار السوق المرجعية من",
    copyright: `\u00a9 ${new Date(NOW).getUTCFullYear()} ${config.siteName}${(config.legalName || config.businessName) ? `، خدمة ${esc(config.legalName || config.businessName)}` : ""}. تُدار من نيروبي. للتواصل: <span class="email">${esc(config.contactEmail)}</span>`
  } : {
    sendTo: "Send money", popularRoutes: "Popular routes", allCountries: "All countries", allRoutes: "All routes", rateAlerts: "Rate alerts", services: "Services", exchangeRates: "Exchange rates",
    buildHouse: "Build a house", sameHouse: "Same house, every country", materialPrices: "Material prices", whatReceipt: "What the receipt prices",
    search: "Search", allPages: "All pages", costIndex: "Remittance Cost Index", guides: "Guides",
    costToBuild: "Cost to build a house", fromGulf: "Sending from the Gulf", about: "About", contact: "Contact",
    howRank: "How we rank", howMakeMoney: "How we make money", privacy: "Privacy", terms: "Terms",
    cookies: "Cookies", accessibility: "Accessibility", embed: "Free widgets for your site", cookieSettings: "Cookie settings", install: "Add SendFair to your home screen",
    disclaimer: "SendFair compares money transfer services and estimates what it costs to build a house back home. We do not send, hold or exchange money, and we do not build the house. Rates change through the day; always confirm the final amount on the provider's own screen before you pay.",
    ratesBy: "Mid-market reference rates by",
    copyright: `\u00a9 ${new Date(NOW).getUTCFullYear()} ${config.siteName}${(config.legalName || config.businessName) ? `, a ${esc(config.legalName || config.businessName)} service` : ""}${config.companyNumber ? ` (company no. ${esc(config.companyNumber)})` : ""}. Run independently from Nairobi${config.legalAddress ? `; ${esc(config.legalAddress)}` : ""}. Contact: <span class="email">${esc(config.contactEmail)}</span>`
  };
  const home = lang === "fr" ? "fr/" : lang === "sw" ? "sw/" : lang === "ar" ? "ar/" : "";
  const FR_COST = new Set(["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda"]);
  return `<footer class="site-footer"><div class="wrap">
<a class="brand" href="${link(prefix, home)}">${logo}<span>SendFair</span></a>
<div class="foot-cols">
<div><h2>${L.buildHouse}</h2><ul>${QC_ON ? `<li><a href="${link(prefix, "quote-check/")}">Quote Check</a></li>` : ""}<li><a href="${link(prefix, "cost-to-build/same-house/")}">${L.sameHouse}</a></li><li><a href="${link(prefix, "cost-to-build/material-prices/")}">${L.materialPrices}</a></li>${fr || sw || ar ? "" : `<li><a href="${link(prefix, "cost-to-build/check-your-quote/")}">Check a quote (free)</a></li><li><a href="${link(prefix, "cost-to-build/materials-index/")}">Materials Price Index</a></li><li><a href="${link(prefix, "cost-to-build/labour-costs/")}">Labour costs</a></li>`}<li><a href="${link(prefix, fr ? "fr/cost-to-build/what-this-receipt-is/" : "cost-to-build/what-this-receipt-is/")}">${L.whatReceipt}</a></li>${fr ? Object.keys(buildCosts.countries || {}).filter((id) => FR_COST.has(id)).map((id) => `<li><a href="${link(prefix, `fr/cost-to-build/${id}/`)}">${esc(capFirst(frReceiver(receiverById[id] || { id, name: buildCosts.countries[id].name })))}</a></li>`).join("") : ""}<li><a href="${link(prefix, lang === "fr" ? "fr/cost-to-build/" : lang === "sw" ? "sw/cost-to-build/" : lang === "ar" ? "ar/cost-to-build/" : "cost-to-build/")}">${L.costToBuild}</a></li></ul></div>
<div><h2>${L.sendTo}</h2><ul>${fr ? corridors.receivers.filter((r) => FR_RECEIVERS.has(r.id)).map((r) => `<li><a href="${link(prefix, frHubRel(r))}">${esc(capFirst(frReceiver(r)))}</a></li>`).join("") : ""}<li><a href="${link(prefix, "send-money-to/")}#countries">${L.allCountries}</a></li><li><a href="${link(prefix, "send-money-to/")}">${L.allRoutes}</a></li><li><a href="${link(prefix, "rates/")}">${L.exchangeRates}</a></li>${fr || sw || ar ? "" : `<li><a href="${link(prefix, "send-money/delivery-times/")}">Delivery times from senders</a></li>`}<li><a href="${link(prefix, "")}#alerts">${L.rateAlerts}</a></li></ul></div>
<div><h2>${fr ? "Explorer" : sw ? "Gundua" : ar ? "استكشف" : "Explore"}</h2><ul><li><a href="${link(prefix, "guides/")}">${L.guides}</a></li>${fr || sw || ar ? "" : `<li><a href="${link(prefix, "tools/")}">Tools</a></li>`}${!PRUNE.questions && questions.some((q) => q.status === "live") ? `<li><a href="${link(prefix, "questions/")}">Questions</a></li>` : ""}<li><a href="${link(prefix, "flying-home/")}">${fr ? "Réserver un vol" : sw ? "Weka ndege" : ar ? "احجز رحلة" : "Book a flight"}</a></li>${gulfSenders.length ? `<li><a href="${link(prefix, GULF_GUIDE)}">${L.fromGulf}</a></li>` : ""}<li><a href="${link(prefix, "reports/")}">${L.costIndex}</a></li><li><a href="${link(prefix, "search/")}">${L.search}</a></li><li><a href="${link(prefix, "sitemap/")}">${L.allPages}</a></li></ul></div>
<div><h2>SendFair</h2><ul><li><a href="${link(prefix, "about/")}">${L.about}</a></li><li><a href="${link(prefix, "contact/")}">${L.contact}</a></li><li><a href="${link(prefix, "methodology/")}">${L.howRank}</a></li><li><a href="${link(prefix, "disclosure/")}">${L.howMakeMoney}</a></li><li><a href="${link(prefix, "advertise/")}">${fr ? "Publicité" : sw ? "Tangaza" : ar ? "أعلن" : "Advertise"}</a></li><li><a href="${link(prefix, "embed/")}">${L.embed}</a></li>${fr || sw || ar ? "" : `<li><a href="${link(prefix, "follow/")}">Follow us</a></li>`}</ul></div>
</div>
${footerSocials.length ? `<nav class="social" aria-label="Social media">${footerSocials.map((s) => `<a href="${esc(s.url)}" rel="noopener" target="_blank">${s.icon}<span>${s.name}</span></a>`).join("")}</nav>` : ""}
<nav class="foot-legal" aria-label="${fr ? "Liens de pied de page" : sw ? "Viungo vya chini" : ar ? "روابط التذييل" : "Footer"}"><a href="${link(prefix, "privacy/")}">${L.privacy}</a><a href="${link(prefix, "terms/")}">${L.terms}</a><a href="${link(prefix, "cookies/")}">${L.cookies}</a><a href="${link(prefix, "accessibility/")}">${L.accessibility}</a><button type="button" class="cookie-settings" id="sf-cookie-settings" hidden>${L.cookieSettings}</button><button type="button" class="install-btn" id="sf-install" hidden>${L.install}</button></nav>
<p>${L.disclaimer}</p>
<p>${L.ratesBy} <a href="https://www.exchangerate-api.com" rel="noopener" target="_blank">ExchangeRate-API</a>.</p>
<p>${L.copyright}</p>
</div></footer>`;
}

// Notification card in the header: what the family's phone would show for today's best option, in their local time.
function phone(ctx) {
  const n = R.notice(ctx);
  const home = R.homeTime(ctx.r.id, NOW);
  return `<figure class="phone" id="sf-phone">
<div class="notif" id="sf-notif"><span class="notif-icon">${wallet}</span><div class="notif-main"><div class="notif-head"><span class="notif-what"><span class="notif-tag">Example</span> <strong id="sf-ph-title">${n.title}</strong></span><span><span id="sf-ph-city">${esc(home.city)}</span> <span id="sf-ph-time">${home.time}</span></span></div><p id="sf-ph-text">${n.text}</p></div></div>
<figcaption>Example notification, not a real payment.${n.cap ? ` It shows what today's best option would deliver: <span id="sf-ph-cap">${n.cap}</span>` : `<span id="sf-ph-cap" hidden></span>`}</figcaption>
</figure>`;
}

// First-transfer offers: the button (added by src/app.js) and the hint in the ranking note only
// appear on a route where at least one checked quote publishes a first-transfer rate.
function routeHasPromo(key) {
  const feed = (wiseFeedData.routes || {})[key] || {};
  return [...(quotes[key] || []), ...Object.values(feed)].some((q) => q && ((q.promo && Number(q.promo.rate) > 0) || R.promoRate(q) > 0));
}
function resultsHtml(ctx) {
  const html = R.renderResults(ctx);
  return routeHasPromo(ctx.key) ? html : html.replace(" (turn on first-transfer offers above if you are new)", "");
}

function tool({ heading, sub, ctx, after = "", strip = "", level = "h1", id = "", bare = false }) {
  const baseQuick = STEP_AMOUNTS[ctx.s.currency] || [];
  const quickList = baseQuick.indexOf(ctx.amount) > -1 ? baseQuick : [...baseQuick, ctx.amount].sort((a, b) => a - b);
  return `<section class="hero"${id ? ` id="${id}"` : ""}><div class="wrap hero-grid">
<div class="hero-copy"><${level}>${heading}</${level}><p class="lede">${sub}</p>${strip}</div>
<div class="hero-side">${phone(ctx)}<div class="picks" id="sf-picks" aria-label="Best service by way of receiving">${R.picks(ctx)}</div></div>
</div></section>
<section class="sheet"><div class="wrap">
<div class="tool">
  <div class="controls">
    <div class="field"><label for="sf-from">Sending from</label><select id="sf-from">${corridors.senders.map((s) => `<option value="${s.id}"${s.id === ctx.s.id ? " selected" : ""}>${esc(s.label)} (${s.currency})</option>`).join("")}</select></div>
    <div class="field"><label for="sf-to">Sending to</label><select id="sf-to">${corridors.receivers.map((r) => `<option value="${r.id}"${r.id === ctx.r.id ? " selected" : ""}>${esc(r.name)} (${r.currency})</option>`).join("")}</select></div>
    <div class="field amount-field"><label for="sf-amount" id="sf-amount-label">You pay in total</label><div class="amount-wrap"><button type="button" id="sf-mode" class="mode-btn" aria-label="Pay ${ctx.s.currency}: switch to the amount they need" title="Switch between the amount you pay and the amount they need">Pay <span class="mode-cur">${ctx.s.currency}</span><span class="mode-ic" aria-hidden="true">⇄</span></button><span id="sf-cur" hidden>${ctx.s.currency}</span><input id="sf-amount" type="number" inputmode="decimal" min="1" step="any" value="${ctx.amount}"><span class="quick" id="sf-quick" role="group" aria-label="Common amounts">${quickList.map((a) => `<button type="button" data-amt="${a}" aria-pressed="${a === ctx.amount}">${a >= 1000 ? a / 1000 + "k" : a}</button>`).join("")}</span></div></div>
    <div class="filters-row"${ctx.rows && ctx.rows.length ? "" : " hidden"}><div class="field payout-field"><span class="label" id="sf-payout-label">They receive by</span><div class="payout-tabs" role="group" aria-labelledby="sf-payout-label">
      <button type="button" data-payout="all" aria-pressed="true">Any</button><button type="button" data-payout="mobile" aria-pressed="false">Mobile<span class="lg"> money</span></button><button type="button" data-payout="bank" aria-pressed="false">Bank</button><button type="button" data-payout="cash" aria-pressed="false">Cash</button>
    </div></div></div>
  </div>
  <div id="sf-results">${resultsHtml(ctx)}</div>
  <div class="tool-meta" id="sf-meta">${R.metaLine(ctx)}</div>
  <p class="note" id="sf-note"${ctx.r.note ? "" : " hidden"}>${esc(ctx.r.note)}</p>
</div>
${bare ? "" : `<ul class="trustbar" aria-label="Why you can trust these rankings">
  <li><strong>Independent.</strong> Run from Nairobi; no provider owns us.</li>
  <li><strong>Checked automatically</strong> through the day, mostly from Wise's public comparison data (the order is still set only by what arrives)${handCheckedRoutes === 0 ? "" : `, and ${handCheckedRoutes} routes checked by hand`}${ctx.rows && ctx.rows.length ? "; each row shows how old it is" : ". This route has no checked price yet"}.</li>
  <li><strong>Standard rates only.</strong> No paid placements; commissions never change the order.</li>
  <li><strong>Ratings shown</strong> from Trustpilot, so you see what customers say.</li>
</ul>`}
${bare ? "" : shareBar(ctx)}${after}
</div></section>`;
}

function shareBar(ctx) {
  const url = ctx.shareUrl || `${site}/${corridorPath(ctx.s, ctx.r)}`;
  const shareLink = `${url}${url.includes("?") ? "&" : "?"}ref=share`;
  return `<div class="share">
<a id="sf-wa" data-url="${esc(url)}" href="https://wa.me/?text=${encodeURIComponent(R.shareText(ctx, url))}" target="_blank" rel="noopener">Share on WhatsApp</a>
<button type="button" id="sf-share-result" data-route="${esc(ctx.key)}" data-amount="${ctx.amount}" data-ts="${esc(ctx.quotesUpdated || "")}" data-link="${esc(shareLink)}">Share this result</button>
<button type="button" id="sf-save-route" data-route="${esc(ctx.key)}" data-amount="${ctx.amount}">Save this route</button>
<button type="button" id="sf-copy">Copy link</button>
<span class="share-msg" id="sf-share-msg" aria-live="polite"></span>
</div>
<div class="share-more" id="sf-share-more" hidden>
<a id="sf-fb" target="_blank" rel="noopener">Facebook</a>
<a id="sf-x" target="_blank" rel="noopener">X</a>
<button type="button" id="sf-wa-text">WhatsApp</button>
<button type="button" id="sf-download">Download image</button>
<button type="button" id="sf-copy2">Copy link</button>
</div>`;
}

function reportSection(ctx) {
  if (!config.reportsEnabled && !DEMO) return "";
  return `<section class="block"><div class="wrap"><form class="report" id="sf-report">
<div class="section-head"><h2>Sent money on this route recently?</h2><p class="lede">Tell other senders how long it took to arrive. It takes five seconds and we never ask who you are.</p></div>
<label for="sf-rep-provider" class="label">Service you used</label>
<select id="sf-rep-provider"><option value="">Choose the service you used</option>${(ctx.checkList || []).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select>
<fieldset><legend>How long until the money arrived?</legend>
<label class="opt"><input type="radio" name="sf-rep-bucket" value="under1h"> Under 1 hour</label>
<label class="opt"><input type="radio" name="sf-rep-bucket" value="sameday"> Same day</label>
<label class="opt"><input type="radio" name="sf-rep-bucket" value="1to2days"> 1&ndash;2 days</label>
<label class="opt"><input type="radio" name="sf-rep-bucket" value="longer"> Longer</label>
</fieldset>
<fieldset class="report-rating"><legend>Rate it (optional)</legend>${[1, 2, 3, 4, 5].map((n) => `<label class="opt"><input type="radio" name="sf-rep-rating" value="${n}"> ${n} ★</label>`).join("")}</fieldset>
<label for="sf-rep-comment" class="label">A short comment (optional, up to 200 characters)</label>
<textarea id="sf-rep-comment" name="comment" maxlength="200" rows="2" placeholder="How did it go?"></textarea>
<button type="submit">Send report</button><p class="report-msg" id="sf-rep-msg" aria-live="polite"></p>
</form>
<div class="comments" id="sf-comments" data-route="${esc(ctx.key)}" hidden><h3>What other senders said</h3><ul></ul></div>
</div></section>`;
}

// Compact weekly rate email box for pages without the comparison tool (guide articles, monthly route
// guides). With JavaScript it signs up through /api/alert (kind "weekly", handled in src/app.js); without
// it, or while weekly emails aren't switched on, the address goes to the newsletter
// (config.newsletterFormAction) as before.
function weeklyForm(s, r, prefix) {
  if (!config.newsletterFormAction) return "";
  const opt = (list, sel, lab) => list.map((x) => `<option value="${x.id}"${x.id === sel ? " selected" : ""}>${esc(lab(x))}</option>`).join("");
  const ts = config.turnstileSiteKey && !DEMO ? ` data-turnstile="${esc(config.turnstileSiteKey)}"` : "";
  return `<form class="news-form sf-weekly" id="weekly" action="${esc(config.newsletterFormAction)}" method="post" data-api="${prefix}api/alert"${ts}${DEMO ? ' data-demo="1"' : ""} novalidate><h2>Free weekly rate email</h2><p>Every Monday: the service that gets the most to your country, after fees. Confirm your address first. Stop anytime.</p>${String(config.newsletterFormAction).includes("embed-subscribe") ? `<input type="hidden" name="embed" value="1">` : ""}<label class="label" for="sf-wk-email">Email</label><input id="sf-wk-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com"><label class="label" for="sf-wk-from">Sending from</label><select id="sf-wk-from" class="wk-from">${opt(corridors.senders, s.id, (x) => x.label)}</select><label class="label" for="sf-wk-to">Sending to</label><select id="sf-wk-to" class="wk-to">${opt(corridors.receivers, r.id, (x) => x.name)}</select><div class="wk-ts"></div><button type="submit">Send me the weekly rate</button><p class="note wk-msg" role="status" aria-live="polite"></p><p class="note"><a href="${link(prefix, "privacy/")}">Privacy</a></p></form>`;
}

// One "Rate alerts" box for every page that has the comparison tool. Email + route, and an optional
// target. With a target it posts to /api/alert (a one-off email when the route reaches it); without one it
// posts a weekly sign-up (kind "weekly": every Monday, the best service for the route). While /api/alert
// answers 503 (email sending not switched on), it subscribes the address to the newsletter
// (config.newsletterFormAction) instead. Without JavaScript the form posts the email to the newsletter only.
function alerts(ctx, prefix = "", opts = {}) {
  const nl = config.newsletterFormAction || "";
  if (!nl && !config.whatsappChannelUrl && !DEMO) return "";
  const s = ctx ? ctx.s : S0, r = ctx ? ctx.r : R0;
  const amount = config.defaultAmounts[s.currency] || 300;
  const top = ctx && ctx.amount === amount ? ctx.rows.find((x) => !x.stale) : null;
  const hint = top ? Math.ceil((top.gets * 1.01) / (top.gets >= 1000 ? 100 : 1)) * (top.gets >= 1000 ? 100 : 1) : "";
  const wa = config.whatsappChannelUrl ? `<p class="ab-wa"><a class="btn-light" href="${esc(config.whatsappChannelUrl)}" target="_blank" rel="noopener">Follow on WhatsApp</a></p>` : "";
  if (!nl && !DEMO) return `<section class="alerts" id="alerts"><div class="wrap"><h2>Rate alerts</h2>${wa}</div></section>`;
  const embed = String(nl).includes("embed-subscribe") ? `<input type="hidden" name="embed" value="1">` : "";
  const ts = config.turnstileSiteKey && !DEMO ? ` data-turnstile="${esc(config.turnstileSiteKey)}"` : "";
  const opt = (list, sel, lab) => list.map((x) => `<option value="${x.id}" data-cur="${x.currency}"${x.id === sel ? " selected" : ""}>${esc(lab(x))}</option>`).join("");
  return `<section class="alerts" id="alerts"><div class="wrap">
<h2>${opts.compact ? "Free weekly rate email" : "Rate alerts"}</h2>
<p>${opts.compact ? "Every Monday: the service that gets the most money to your country. Stop anytime." : "Get a free email every Monday with the service that gets the most to your country, or set a target and we email you once when the best service on your route reaches it. Stop anytime."}</p>
<form class="alert-box" id="sf-alert-form"${nl ? ` action="${esc(nl)}" method="post"` : ""} data-api="${prefix}api/alert"${ts}${DEMO ? ' data-demo="1"' : ""} novalidate>${embed}
<div class="ab-row">
<label class="ab-field ab-email"><span>Email</span><input id="sf-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label>
<label class="ab-field ab-js" hidden><span>Sending from</span><select id="sf-ab-from">${opt(corridors.senders, s.id, (x) => `${x.label} (${x.currency})`)}</select></label>
<label class="ab-field ab-js" hidden><span>Sending to</span><select id="sf-ab-to">${opt(corridors.receivers, r.id, (x) => `${x.name} (${x.currency})`)}</select></label>
</div>
${opts.compact ? "" : `<fieldset class="ab-target ab-js" hidden><legend>Optional: email me once when they'd receive at least this much</legend>
<div class="ab-row">
<label class="ab-field"><span>When I send <b id="sf-ab-scur">${s.currency}</b></span><input id="sf-ab-amount" type="number" min="1" step="any" inputmode="decimal" value="${amount}"></label>
<label class="ab-field"><span>they'd receive at least <b id="sf-ab-rcur">${r.currency}</b></span><input id="sf-ab-target" type="number" min="1" step="any" inputmode="decimal" placeholder="${hint ? `e.g. ${hint}` : "Leave empty for the weekly email"}"></label>
</div>
</fieldset>`}
<div class="ab-ts" id="sf-ab-ts"></div>
<div class="ab-row"><button type="submit">${opts.compact ? "Get the weekly email" : "Get rate alerts"}</button></div>
<p class="ab-note">${opts.compact ? "You confirm your address first." : "No target: the free weekly rate email for this route, every Monday. With a target: one email when it is reached. Either way you confirm your address first."} <a href="${link(prefix, "privacy/")}">Privacy</a></p>
<p class="af-msg" id="sf-alert-msg" role="status" aria-live="polite"></p>
</form>${opts.compact ? "" : wa}
</div></section>`;
}

function houseNote(r, prefix) {
  const c = buildCosts.countries && buildCosts.countries[r.id];
  if (!c) return "";
  const est = BC.estimate(buildCosts, r.id, 110, 1, midmarket.rates || {});
  if (!est || !(est.total > 0)) return "";
  return `<h2>Building a house in ${esc(r.name)}</h2>
<p>A 3-bedroom bungalow in ${esc(materialWhere(c))} needs about ${esc(plain(R.money(est.total, est.currency)))} for the build, on prices updated ${esc(BUILD_DATE)}. You can switch the roof sheet, windows, doors, tiles, ceiling and paint. Land and the contractor's fee are not included. <a href="${link(prefix, `cost-to-build/${r.id}/`)}">Open the ${esc(r.name)} house calculator</a> before you send a lump sum.</p>`;
}

function buildWidget(prefix, countryId, lang, opts = {}) {
  const ui = {
    en: { country: "Country", from: "Sending the money from", house: "House", bungalow: "Bungalow", maisonette: "Maisonette", houseHint: "Same floor area. A maisonette is two floors on a smaller footprint.", finish: "Finish", economy: "Economy", standard: "Standard", luxury: "Luxury", finishHint: "Standard is the listed price. Economy and luxury change tiles, paint, doors, windows and fittings only. Structure, labour and the permit stay on the listed price.", plot: "Plot", flat: "Flat, on a road", steep: "Steep or far", plotHint: "Steep or far adds a planning allowance to sand and ballast. A soil test is still required.", size: "House size", area: "Floor area, square metres", wait: "Working out the quantities…", quote: "Their lump sum, in this country's currency", paste: "Paste their figure", under: "Under the receipt. Off until you include them.", contingency: "10% contingency", contractor: "Contractor's fee, where a margin is published", professional: "Architect and engineer" },
    fr: { country: "Pays", from: "Envoi depuis", house: "Maison", bungalow: "Plain-pied", maisonette: "Deux niveaux", houseHint: "Même surface. Deux niveaux, c'est la même surface sur une emprise plus petite.", finish: "Finition", economy: "Économie", standard: "Standard", luxury: "Luxe", finishHint: "Le standard est le prix affiché. Économie et luxe ne changent que le carrelage, la peinture, les portes, les fenêtres et les appareils. La structure, la main-d'œuvre et le permis restent au prix affiché.", plot: "Terrain", flat: "Plat, sur une route", steep: "Pentu ou loin", plotHint: "Pentu ou loin ajoute une marge sur le sable et le gravier. Une étude de sol reste nécessaire.", size: "Taille", area: "Surface, mètres carrés", wait: "Calcul des quantités…", quote: "Leur somme, dans la monnaie du pays", paste: "Collez leur chiffre", under: "Sous le reçu. Hors du total tant que vous ne les cochez pas.", contingency: "Imprévus de 10 %", contractor: "Marge de l'entrepreneur, là où elle est publiée", professional: "Architecte et ingénieur" },
    sw: { country: "Nchi", from: "Kutuma pesa kutoka", house: "Nyumba", bungalow: "Ghorofa moja", maisonette: "Ghorofa mbili", houseHint: "Eneo lile lile. Ghorofa mbili ni eneo lile lile kwenye kiwanja kidogo.", finish: "Umaliziaji", economy: "Rahisi", standard: "Kawaida", luxury: "Anasa", finishHint: "Kawaida ni bei iliyoorodheshwa. Rahisi na anasa hubadilisha vigae, rangi, milango, madirisha na vifaa tu.", plot: "Kiwanja", flat: "Tambavu, kando ya barabara", steep: "Mwinuko au mbali", plotHint: "Mwinuko au mbali huongeza posho kwenye mchanga na kokoto. Uchunguzi wa udongo bado unahitajika.", size: "Ukubwa wa nyumba", area: "Eneo, mita za mraba", wait: "Inakokotoa kiasi…", quote: "Jumla yao, kwa sarafu ya nchi hii", paste: "Bandika takwimu yao", under: "Chini ya risiti. Nje ya jumla hadi uweke alama.", contingency: "Akiba ya 10%", contractor: "Ada ya mkandarasi, pale inapochapishwa", professional: "Mbunifu na mhandisi" },
    ar: { country: "الدولة", from: "إرسال المال من", house: "البيت", bungalow: "طابق واحد", maisonette: "طابقان", houseHint: "نفس المساحة. الطابقان هما المساحة نفسها على قطعة أصغر.", finish: "التشطيب", economy: "اقتصادي", standard: "قياسي", luxury: "فاخر", finishHint: "القياسي هو السعر المدرج. الاقتصادي والفاخر يغيّران البلاط والطلاء والأبواب والنوافذ والتجهيزات فقط.", plot: "القطعة", flat: "مستوية على طريق", steep: "منحدرة أو بعيدة", plotHint: "المنحدرة أو البعيدة تضيف بدل تخطيط للرمل والحصى. فحص التربة ما زال مطلوباً.", size: "حجم البيت", area: "المساحة بالمتر المربع", wait: "جارٍ حساب الكميات…", quote: "مبلغهم بعملة هذه الدولة", paste: "الصق رقمهم", under: "تحت الإيصال. خارج المجموع حتى تختارها.", contingency: "احتياطي 10%", contractor: "أتعاب المقاول حيث نُشر الهامش", professional: "المهندس المعماري والمهندس" }
  };
  const L = ui[lang] || ui.en;
  const code = ui[lang] ? lang : "en";
  const extra = `${opts.factor && opts.factor !== 1 ? ` data-factor="${opts.factor}"` : ""}${opts.size ? ` data-size="${esc(opts.size)}"` : ""}${opts.city ? ` data-city="${esc(opts.city)}"` : ""}`;
  return `<div class="build-tool" id="sf-build" data-country="${esc(countryId)}" data-root="${prefix}" data-lang="${code}"${extra}>
<div class="build-controls">
  <label>${L.country} <select id="sf-build-country"></select></label>
  <label>${L.from} <select id="sf-build-from"></select></label>
</div>
<div class="build-controls">
  <div class="field"><span class="label" id="sf-storey-label">${L.house}</span><div class="payout-tabs" id="sf-build-storey" role="group" aria-labelledby="sf-storey-label"><button type="button" data-storeys="1" aria-pressed="true">${L.bungalow}</button><button type="button" data-storeys="2" aria-pressed="false">${L.maisonette}</button></div><span class="hint">${L.houseHint}</span></div>
  <div class="field"><span class="label" id="sf-finish-label">${L.finish}</span><div class="payout-tabs" id="sf-build-finish" role="group" aria-labelledby="sf-finish-label"><button type="button" data-finish="economy">${L.economy}</button><button type="button" data-finish="standard" aria-pressed="true">${L.standard}</button><button type="button" data-finish="luxury">${L.luxury}</button></div><span class="hint">${L.finishHint}</span></div>
  <div class="field"><span class="label" id="sf-site-label">${L.plot}</span><div class="payout-tabs" id="sf-build-site" role="group" aria-labelledby="sf-site-label"><button type="button" data-site="flat" aria-pressed="true">${L.flat}</button><button type="button" data-site="steep">${L.steep}</button></div><span class="hint">${L.plotHint}</span></div>
</div>
<div class="size-picks" id="sf-build-sizes" role="group" aria-label="${L.size}"></div>
<div id="sf-build-custom" hidden><label>${L.area} <input id="sf-build-m2" type="number" min="20" max="500" step="1" value="120"></label></div>
<div id="sf-build-out"><p class="note">${L.wait}</p></div>
<div class="build-side">
  <label>${L.quote} <input id="sf-build-quote" inputmode="decimal" placeholder="${L.paste}" autocomplete="off"></label>
  <fieldset>
    <legend>${L.under}</legend>
    <label><input id="sf-x-contingency" type="checkbox"> ${L.contingency}</label>
    <label><input id="sf-x-contractor" type="checkbox"> ${L.contractor}</label>
    <label><input id="sf-x-professional" type="checkbox"> ${L.professional}</label>
  </fieldset>
</div>
</div>`;
}

// ---------- Quote Check (paid builder-quote review) ----------
const QUOTE_CHECK_LOCAL_TERMS = {
  kenya: "mabati, sandcrete blocks, river sand and fundi days",
  nigeria: "Dangote cement, sandcrete blocks, sharp sand, granite and bricklayer days",
  ghana: "Ghacem cement, sandcrete blocks, chippings and mason days",
  uganda: "iron sheets, concrete blocks, lake sand and mason days",
  tanzania: "iron sheets, concrete blocks, sand and mason days",
  zambia: "iron sheets, concrete blocks, sand and bricklayer days",
  zimbabwe: "IBR sheets, concrete blocks, sand and builder days",
  southafrica: "IBR sheets, concrete blocks, sand and builder days"
};
function quoteCheckCurrencyOptions(selected) {
  const set = new Set(Object.values(buildCosts.countries).map((c) => c.currency));
  for (const cur of Object.keys(QC.prices)) set.add(cur);
  ["USD", "GBP", "EUR"].forEach((c) => set.add(c));
  return [...set].sort().map((c) => `<option value="${esc(c)}"${c === selected ? " selected" : ""}>${esc(c)}</option>`).join("");
}
// Only show prices in a currency the payment account can actually charge (a Kenyan Paystack account
// charges KES), so a visitor is never shown NGN 12,000 and then charged KES 1,500.
function quoteCheckShownPrices() {
  const allowed = !QC_TEST && QC.payment && Array.isArray(QC.payment.currencies) && QC.payment.currencies.length ? QC.payment.currencies.map((c) => String(c).toUpperCase()) : null;
  if (!allowed) return { prices: QC.prices, def: QC.defaultPriceCurrency };
  const prices = Object.fromEntries(Object.entries(QC.prices).filter(([c]) => allowed.includes(c)));
  if (!Object.keys(prices).length) return { prices: QC.prices, def: QC.defaultPriceCurrency };
  return { prices, def: prices[QC.defaultPriceCurrency] ? QC.defaultPriceCurrency : Object.keys(prices)[0] };
}
function quoteCheckPriceString() {
  return Object.entries(quoteCheckShownPrices().prices).map(([cur, amount]) => `${cur} ${Number(amount).toLocaleString("en")}`).join(" · ");
}
function quoteCheckClientConfig() {
  return {
    enabled: QC_ON,
    prices: quoteCheckShownPrices().prices,
    defaultPriceCurrency: quoteCheckShownPrices().def,
    maxFiles: QC.limits.maxFiles,
    maxFileMb: QC.limits.maxFileMb,
    maxTotalMb: QC.limits.maxTotalMb,
    testMode: QC_TEST,
    countries: Object.fromEntries(Object.entries(buildCosts.countries).map(([id, c]) => [id, { currency: c.currency, name: c.name }]))
  };
}

// While Quote Check is closed: one waiting-list box (Buttondown, tagged quote-check) instead of a dead button.
function qcWaitlist() {
  const nl = config.newsletterFormAction || "";
  const form = nl ? `<form class="qc-wait" action="${esc(nl)}" method="post" target="_blank">${nl.includes("embed-subscribe") ? `<input type="hidden" name="embed" value="1">` : ""}<input type="hidden" name="tag" value="quote-check"><label class="label" for="sf-qc-wait">Email</label><input id="sf-qc-wait" name="email" type="email" required autocomplete="email" placeholder="you@example.com"><button type="submit" class="qc-btn">Tell me when it opens</button></form>` : "";
  return `<div class="qc-wait-box"><p>Leave your email and we'll tell you the day it opens (one email; confirm your address first).</p>${form}</div>`;
}

function quoteCheckHero(countryId) {
  const c = countryId ? buildCosts.countries[countryId] : null;
  const where = c ? ` in ${esc(c.name)}` : "";
  const price = quoteCheckPrice(QC, c ? c.currency : "KES");
  return `<section class="qc-hero"><div class="wrap">
<div>
<p class="qc-kicker">SendFair Quote Check${c ? " · " + esc(c.name) : ""}</p>
<h1>Is your builder's quote${where} fair?</h1>
<p class="qc-lede">We check it line by line against today's local prices — cement, blocks, roofing, tiles, labour days and the permit — and show you where it sits. You see the quote total and how many lines we can match before you pay.</p>
${QC_ON ? `<div class="qc-hero-actions"><a class="qc-btn" href="#check">Check my quote</a><a class="qc-btn qc-btn-ghost" href="#sample">See a sample report</a></div>` : qcWaitlist()}
</div>
<div class="qc-hero-card">
<p class="qc-kicker">One-off fee</p>
<p class="qc-price" data-qc-price>${price.currency} ${Number(price.amount).toLocaleString("en")}</p>
<p style="font-size:.82rem;color:var(--on-indigo-muted);margin:0 0 12px">Free preview first. Pay only to unlock the line-by-line report.</p>
<ul>
<li>Every matched line, with our local price and the date checked</li>
<li>A verdict: below, within, above or well above typical</li>
<li>Quantity checks and questions to ask your builder</li>
<li>A private web report and a PDF by email</li>
</ul>
</div>
</div></section>`;
}

function quoteCheckPanels(countryId) {
  const c = countryId ? buildCosts.countries[countryId] : null;
  return `<section class="qc-block"><div class="wrap">
<div class="qc-section-head"><h2>What we check, and what we don't</h2><p>${c ? `The same published ${esc(c.name)} prices behind our <a href="${link("../../", `cost-to-build/${countryId}/`)}">house calculator</a>, applied to the quote in front of you.` : "The same published prices behind our house calculator, applied to the quote in front of you."}</p></div>
<div class="qc-two">
<div class="qc-panel yes"><h3>What we check</h3><ul>
<li>Cement, steel, sand, ballast, blocks, roofing, timber, windows, doors, tiles, ceiling, paint, kitchen, wardrobes, plumbing and electrical lines.</li>
<li>Trade days: mason, labourer, carpenter, painter, electrician and plumber, where the quote prices them separately.</li>
<li>The published building permit and plan fees for the stated floor area.</li>
<li>The quote's own arithmetic: quantity x unit price against the line total, and the lines against the quote total.</li>
<li>Quantity sanity checks for cement, blocks, roofing and other items, using the same planning take-off as the calculator.</li>
<li>A currency conversion at the mid-market rate when the quote is written in a different currency from the price list.</li>
</ul></div>
<div class="qc-panel no"><h3>What we don't check</h3><ul>
<li>The plot of land, stamp duty, survey and title work.</li>
<li>The contractor's fee, profit, overhead, financing and site preliminaries.</li>
<li>Architect's, engineer's and quantity surveyor's fees, and design changes.</li>
<li>Structural design, soil conditions, retaining walls, water and power connections.</li>
<li>Anything not in our price data, including imported or specialist finishes. Those lines are listed as not checked, never given an invented price.</li>
<li>Whether the builder is honest or the workmanship is good. We check the numbers, not the person.</li>
</ul></div>
</div>
</div></section>`;
}

function quoteCheckSteps() {
  return `<section class="qc-block alt"><div class="wrap">
<div class="qc-section-head"><h2>How it works</h2><p>Upload the quote. We read it, check it and show you a free preview before you pay.</p></div>
<div class="qc-steps">
<div class="qc-step"><h3>Upload the quote</h3><p>A PDF, a photo of a printed or handwritten quote, an XLSX or a CSV. Up to ${QC.limits.maxFiles} files, ${QC.limits.maxFileMb} MB each.</p></div>
<div class="qc-step"><h3>See the free preview</h3><p>The number of line items, the quote total we detected, and how many lines we can match to our local prices. No line-level verdicts yet.</p></div>
<div class="qc-step"><h3>Pay once, read the report</h3><p>Unlock the line-by-line table, the verdict, quantity checks and the questions to ask. The private link works on your phone; the PDF arrives by email.</p></div>
</div>
</div></section>`;
}

function quoteCheckForm(prefix, countryId) {
  const selected = countryId || "kenya";
  const c = buildCosts.countries[selected] || buildCosts.countries.kenya;
  const price = quoteCheckPrice(QC, c.currency);
  const countryOptions = Object.entries(buildCosts.countries).map(([id, x]) => `<option value="${esc(id)}"${id === selected ? " selected" : ""}>${esc(x.name)} (${esc(x.currency)})</option>`).join("");
  const disabled = QC_ON ? "" : " disabled";
  return `<div class="qc-form-wrap">
<form class="qc-form" id="qc-form" method="post" action="/api/quote-check/upload" enctype="multipart/form-data" data-enabled="${QC_ON ? "true" : "false"}" data-config="${esc(JSON.stringify(quoteCheckClientConfig()))}">
<h2>Check my quote</h2>
<p class="qc-hint">Free preview first. We ask for the country, the house and an email so we can send the report and match the right local prices.</p>
<div id="qc-disabled" class="qc-alert qc-test"${QC_ON ? " hidden" : ""}><strong>Quote Check opens soon.</strong> We are not taking quotes yet. Email <a href="mailto:hello@sendfair.africa">hello@sendfair.africa</a> and we will tell you when it opens.</div>
${QC_TEST && QC_ON ? '<div class="qc-alert qc-test"><strong>Test mode.</strong> Sample quotes are used for Kenya, Nigeria and Ghana. No card is charged. Do not use this build for real customers.</div>' : ""}
<div class="qc-grid">
<div class="qc-field"><label for="qc-country">Country</label><select id="qc-country" name="country" required>${countryOptions}</select></div>
<div class="qc-field"><label for="qc-town">Town, county or state</label><input id="qc-town" name="town" type="text" maxlength="120" placeholder="e.g. ${esc(c.city || "Nairobi")}" required></div>
<div class="qc-field"><label for="qc-bedrooms">Bedrooms</label><select id="qc-bedrooms" name="bedrooms" required>${[1,2,3,4,5,6].map((n) => `<option value="${n}"${n === 3 ? " selected" : ""}>${n}${n === 6 ? "+" : ""}</option>`).join("")}</select></div>
<div class="qc-field"><label for="qc-storeys">House type</label><select id="qc-storeys" name="storeys" required><option value="1" selected>Bungalow (one floor)</option><option value="2">Maisonette (two floors)</option></select></div>
<div class="qc-field"><label for="qc-m2">Approximate floor area, m²</label><input id="qc-m2" name="m2" type="number" min="20" max="1000" step="1" value="110" required><span class="qc-hint">A 3-bedroom bungalow is often about 100–120 m².</span></div>
<div class="qc-field"><label for="qc-quote-currency">Quote currency</label><select id="qc-quote-currency" name="quoteCurrency" required>${quoteCheckCurrencyOptions(c.currency)}</select></div>
<div class="qc-field full"><label for="qc-email">Email for the report</label><input id="qc-email" name="email" type="email" autocomplete="email" maxlength="200" placeholder="you@example.com" required><span class="qc-hint">We send the private report link and the PDF here.</span></div>
</div>
<div class="qc-field full">
<span class="qc-label" id="qc-files-label">The quote</span>
<div class="qc-drop" id="qc-drop" role="button" tabindex="0" aria-labelledby="qc-files-label">
<strong>Drop the quote here, or click to choose</strong>
<span>PDF, JPG/PNG photo, XLSX or CSV · up to ${QC.limits.maxFiles} files · ${QC.limits.maxFileMb} MB each</span>
<label class="sr-only" for="qc-files">Choose the quote files (PDF, JPG, PNG, XLSX or CSV)</label><input id="qc-files" name="files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx,.csv" required${disabled}>
</div>
<ul class="qc-files" id="qc-file-list" aria-live="polite"></ul>
</div>
<label class="qc-consent"><input type="checkbox" name="consent" value="on" required><span>I agree to SendFair processing these files to produce this report, and I accept the <a href="${link(prefix, "terms/")}">terms</a> and the <a href="${link(prefix, "privacy/")}">privacy policy</a>. I confirm I have the right to share this quote.</span></label>
<div class="qc-error" id="qc-error" role="alert" tabindex="-1" hidden></div>
<div class="qc-progress" id="qc-progress" hidden><span class="qc-spinner" aria-hidden="true"></span><span>Uploading and reading the quote…</span></div>
<button class="qc-btn" id="qc-submit" type="submit"${disabled}>Check my quote</button>
<noscript><p class="qc-small">Quote Check needs JavaScript to upload the files. Email <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a> if you cannot use the form.</p></noscript>
</form>
<div class="qc-side">
<div class="qc-side-card"><h3>One-off fee</h3><p class="qc-side-price" data-qc-price>${price.currency} ${Number(price.amount).toLocaleString("en")}</p><p>Free preview first. Pay only if you want the line-by-line report. The charge currency is confirmed at checkout.</p></div>
<div class="qc-side-card"><h3>What you get</h3><ul><li>A private web report with a line-by-line table.</li><li>Our typical unit price and the date we checked it.</li><li>A PDF sent to your email.</li><li>The unmatched lines, listed separately as not checked.</li><li>Questions to ask your builder.</li></ul></div>
<div class="qc-side-card"><h3>Your files</h3><p>Stored privately, never on a public URL. Deleted together with the extracted data ${QC.retentionDays} days after the report. Under the Kenya Data Protection Act and, for diaspora users, GDPR/UK GDPR.</p></div>
</div>
</div>`;
}

function quoteCheckSample(countryId) {
  const c = countryId ? buildCosts.countries[countryId] : buildCosts.countries.kenya;
  const cur = c.currency;
  return `<section class="qc-block" id="sample"><div class="wrap">
<div class="qc-section-head"><h2>A sample report</h2><p>Example figures from a Kenya quote, shown to explain the format. They are not a real quote and not a price for your house.</p></div>
<div class="qc-cards">
<div class="qc-card"><span class="qc-card-k">Quote total detected</span><strong class="qc-card-v">KES 3,642,600</strong><span class="qc-card-s">19 line items</span></div>
<div class="qc-card"><span class="qc-card-k">SendFair estimate for matched items</span><strong class="qc-card-v">KES 2,859,130</strong><span class="qc-card-s">16 of 19 lines matched</span></div>
<div class="qc-card"><span class="qc-card-k">Difference on matched items</span><strong class="qc-card-v qc-up">+KES 525,970</strong><span class="qc-card-s">+18.4% · matched value KES 3,385,100</span></div>
<div class="qc-card qc-verdict qc-flag-above"><span class="qc-card-k">Verdict</span><strong class="qc-card-v">Above typical</strong><span class="qc-card-s">Ask about the flagged lines before you agree.</span></div>
</div>
<div class="table-wrap qc-table-wrap"><table class="rates-table qc-table">
<caption>Sample line-by-line rows. Our prices updated ${esc(BUILD_DATE)}.</caption>
<thead><tr><th>Item as written</th><th>Our match</th><th class="num">Qty</th><th>Unit</th><th class="num">Quoted unit</th><th class="num">Our typical unit</th><th class="num">Difference</th><th>Flag</th></tr></thead>
<tbody>
<tr><td><strong>Cement, 50kg bags</strong></td><td>Cement<span class="qc-line-note">Bamburi Fundi, top of the range</span></td><td class="num">650</td><td>bags</td><td class="num">KES 820</td><td class="num">KES 780<span class="qc-src">checked ${esc(lineDate("kenya", "cement"))}</span></td><td class="num"><span class="qc-flag-within">+5.1%</span></td><td><span class="qc-flag qc-flag-within">Within typical range</span></td></tr>
<tr><td><strong>Mabati iron sheets, gauge 30</strong></td><td>Roofing</td><td class="num">220</td><td>m²</td><td class="num">KES 720</td><td class="num">KES 580<span class="qc-src">checked ${esc(lineDate("kenya", "roof"))}</span></td><td class="num"><span class="qc-flag-above">+24.1%</span></td><td><span class="qc-flag qc-flag-above">Above typical</span></td></tr>
<tr><td><strong>Ceiling boards</strong></td><td>Ceiling boards<span class="qc-line-note">arithmetic does not add up</span></td><td class="num">110</td><td>m²</td><td class="num">KES 380</td><td class="num">KES 268<span class="qc-src">checked ${esc(lineDate("kenya", "ceiling"))}</span></td><td class="num"><span class="qc-flag-well">+41.8%</span></td><td><span class="qc-flag qc-flag-well">Well above typical</span></td></tr>
<tr><td><strong>Machine-cut stones 9x9</strong></td><td>Not checked<span class="qc-line-note">our boundary-wall price is per metre, the quote is per piece</span></td><td class="num">500</td><td>pieces</td><td class="num">KES 60</td><td class="num">—</td><td class="num">—</td><td><span class="qc-flag qc-flag-none">Not checked</span></td></tr>
<tr><td><strong>Architect's fee</strong></td><td>Not checked<span class="qc-line-note">outside our price data</span></td><td class="num">1</td><td>each</td><td class="num">KES 150,000</td><td class="num">—</td><td class="num">—</td><td><span class="qc-flag qc-flag-none">Not checked</span></td></tr>
</tbody></table></div>
<p class="qc-small">The full report also lists quantity checks and the questions to ask your builder. Prices are updated ${esc(BUILD_DATE)}.</p>
</div></section>`;
}

function quoteCheckFaqs(countryId) {
  const c = countryId ? buildCosts.countries[countryId] : null;
  const where = c ? ` in ${c.name}` : "";
  const cur = c ? c.currency : "KES";
  const price = quoteCheckPrice(QC, cur);
  return [
    ["What is SendFair Quote Check?", `It is a paid review of a builder's quote${where}. We read the quote, match each line to the same published local prices behind our house calculator, and show you where the quote sits. It is a comparison, not a valuation or a quantity survey.`],
    ["What do you check?", "Materials, trade days, the published permit fees, the quote's own arithmetic, and quantities where we have a planning take-off. Every matched line shows our typical unit price and the date we checked it."],
    ["What don't you check?", "Land, the contractor's fee or profit, architect's and engineer's fees, structural design, soil conditions, site preliminaries and anything not in our price data. Those lines are listed separately as not checked; we never invent a price for them."],
    ["How much does it cost?", `One-off fee: ${price.currency} ${Number(price.amount).toLocaleString("en")} for a ${cur} quote. ${Object.keys(quoteCheckShownPrices().prices).length > 1 ? `Other currencies: ${quoteCheckPriceString()}.` : `A quote in another currency costs the equivalent of ${price.currency} ${Number(price.amount).toLocaleString("en")}, charged in ${price.currency}.`} The free preview comes first; you pay only to unlock the line-by-line report. The exact charge currency is confirmed at checkout.`],
    ["When do I pay?", "After you upload. You see the number of line items, the quote total and how many lines we can match for free. The line-level verdicts unlock after payment."],
    ["What can I upload?", `A PDF, a JPG or PNG photo of a printed or handwritten quote, an XLSX spreadsheet or a CSV bill of quantities. Up to ${QC.limits.maxFiles} files, ${QC.limits.maxFileMb} MB each.`],
    ["How current are the prices?", `The house-build prices were updated ${BUILD_DATE} and are refreshed monthly. Every report shows the date on each matched price. Prices vary by site, supplier and season.`],
    ["What happens to my files?", `They are stored privately, never on a public URL, and deleted together with the extracted data ${QC.retentionDays} days after the report. Payment records are kept for accounting. The privacy policy on this site explains this in full.`],
    ["What if my quote is in a different currency?", "We compare in the country's price currency and convert the quote at the mid-market rate on the day. The report states the rate it used."],
    ["Is this a professional valuation?", "No. It is an estimate for comparison, not a professional valuation or quantity survey. Always confirm a price with your own supplier and ask your builder about anything flagged."]
  ];
}

function quoteCheckPage(countryId) {
  const c = countryId ? buildCosts.countries[countryId] : null;
  const name = c ? c.name : "";
  const terms = countryId && QUOTE_CHECK_LOCAL_TERMS[countryId] ? QUOTE_CHECK_LOCAL_TERMS[countryId] : "cement, blocks, roofing, sand, labour days and the permit";
  const faqs = quoteCheckFaqs(countryId);
  const rel = countryId ? `quote-check/${countryId}/` : "quote-check/";
  const prefix = countryId ? "../../" : "../";
  const price = quoteCheckPrice(QC, c ? c.currency : "KES");
  const title = countryId
    ? `Quote Check ${name}: is your builder's quote fair? · ${config.siteName}`
    : `Quote Check: is your builder's quote fair? · ${config.siteName}`;
  const description = countryId
    ? `Send a builder's quote in ${name} for a line-by-line check against today's local prices: ${terms}. Free preview, then a paid report.`
    : `Check a builder's quote line by line against today's local prices in 17 African countries. Free preview, then a fixed-fee report with a verdict, quantity checks and questions to ask.`;
  const trail = countryId
    ? [[config.siteName, ""], ["Quote Check", "quote-check/"], [name, rel]]
    : [[config.siteName, ""], ["Quote Check", rel]];
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `SendFair Quote Check${countryId ? " " + name : ""}`,
      serviceType: "Builder quote review",
      provider: { "@type": "Organization", name: config.siteName, url: site },
      areaServed: countryId ? name : Object.values(buildCosts.countries).map((x) => x.name),
      description: "A line-by-line comparison of a builder's quote with SendFair's published local construction prices.",
      offers: { "@type": "Offer", price: price.amount, priceCurrency: price.currency, availability: QC_ON ? "https://schema.org/InStock" : "https://schema.org/PreOrder" }
    },
    crumbs(trail),
    faqLd(faqs)
  ];
  if (!QC_ON) {
    // Closed: one plain page with the waiting-list box. No fee, no sample report and no Offer price in the
    // search data, so nothing reads as a paid service people cannot use (AdSense review, December 2026).
    const closedTrail = countryId ? [[config.siteName, ""], ["Quote Check", "quote-check/"], [name, rel]] : [[config.siteName, ""], ["Quote Check", rel]];
    const closedBody = `<section class="block page"><div class="wrap"><article class="prose">
${crumbNav(prefix, closedTrail)}
<h1>Quote Check${countryId ? " for " + esc(name) : ""} is not open yet</h1>
<p class="lede">Quote Check will compare a builder's quote line by line with the local prices behind our house calculator. It is not taking quotes yet, because we are still checking those prices.</p>
${qcWaitlist()}
<p>Until then, the free <a href="${link(prefix, countryId ? `cost-to-build/${countryId}/` : "cost-to-build/")}">house cost calculator</a> shows the materials, trade days and permit we would check, with the date each price was last checked.</p>
</article></div></section>`;
    write(rel + "index.html", page({
      prefix, canonical: rel, noindex: true, og: "home", extraCss: ["quote-check.css"],
      title: `Quote Check${countryId ? " " + name : ""} (not open yet) · ${config.siteName}`,
      description: "SendFair Quote Check is not open yet. Leave your email to hear when it opens.",
      jsonld: [crumbs(closedTrail)], body: closedBody
    }));
    return;
  }
  const qcCheckBlock = `<section class="qc-block" id="check"><div class="wrap">
<div class="qc-section-head"><h2>Upload the quote</h2><p>${countryId ? `Prices are the published ${esc(name)} figures behind our <a href="${link(prefix, `cost-to-build/${countryId}/`)}">${esc(name)} house calculator</a>.` : "Choose the country and we use that country's published prices. The report is a comparison, not a valuation."}</p></div>
${quoteCheckForm(prefix, countryId)}
</div></section>`;
  const body = `${quoteCheckHero(countryId)}
${quoteCheckPanels(countryId)}
${quoteCheckSteps()}
${QC_ON ? qcCheckBlock : `<section class="qc-block" id="check"><div class="wrap"><div class="qc-section-head"><h2>Quote Check opens soon</h2><p>We are not taking quotes yet. Leave your email at the top of this page and we will tell you when it opens.</p></div></div></section>`}
${quoteCheckSample(countryId)}
<section class="qc-block alt"><div class="wrap">
<div class="qc-section-head"><h2>Questions</h2></div>
${faqBlock(faqs)}
<p class="qc-small">Quote Check is run by ${esc(config.legalName || config.siteName)} from Nairobi. It is an estimate for comparison, not a professional valuation or quantity survey. Read the <a href="${link(prefix, "privacy/")}">privacy policy</a> and the <a href="${link(prefix, "terms/")}">terms</a>.</p>
${countryId ? "" : `<h2>Quote Check by country</h2><ul class="route-links">${Object.keys(buildCosts.countries).map((id) => `<li><a href="${link(prefix, `quote-check/${id}/`)}">${esc(buildCosts.countries[id].name)}</a></li>`).join("")}</ul>`}
${countryId ? `<p><a class="btn" href="${link(prefix, `cost-to-build/${countryId}/`)}">Price the whole house in ${esc(name)}</a></p>` : ""}
</div></section>`;
  write(rel + "index.html", page({
    prefix, canonical: rel, noindex: !QC_ON, og: "home", extraCss: ["quote-check.css"], extraJs: "quote-check.js",
    title, description, jsonld: ld, body
  }));
  if (QC_ON) urls.push(rel);
}

// "Everything SendFair does": one short tile per service, grouped, right under the comparison.
function serviceGroups(prefix) {
  return [
    { title: "Build a house", items: [
      { id: "calculator", href: link(prefix, "cost-to-build/"), name: "House cost calculator", text: `Price walls, roof, finishes, labour and the permit in ${Object.keys(buildCosts.countries).length} countries.` },
      // Quote Check is listed only once it takes quotes: a menu item that says "Opens soon" is a dead end.
      ...(QC_ON ? [{ id: "quote-check", href: link(prefix, "quote-check/"), name: "Quote Check", text: "Is your builder's quote fair? We check it line by line against local prices." }] : [])
    ] },
    { title: "Send money", items: [
      { id: "compare", href: link(prefix, "") + "#send-money", name: "Compare transfers", text: "See which service delivers the most on your route, after fees and the rate markup." },
      { id: "rates", href: link(prefix, "rates/"), name: "Exchange rates today", text: "Every currency pair, with today's mid-market rate and the 7-day change." },
      { id: "index", href: link(prefix, "reports/"), name: "Remittance Cost Index", text: "What sending money home really costs, route by route, every month." }
    ] },
    { title: "Book a flight", items: [
      { id: "flying-home", href: link(prefix, "flying-home/"), name: "Book a flight", text: "Search flights between any cities, then book on Aviasales or Kiwi.com." }
    ] },
    { title: "Stay updated", items: [
      { id: "alerts", href: link(prefix, "") + "#alerts", name: "Rate alerts", text: "A free email every Monday with the best service for your route." }
    ] }
  ];
}

// Only link question pages that will actually be written (a question with no data today is skipped).
const QUESTION_HAS_DATA = new Map();
const questionHasData = (q) => {
  if (!QUESTION_HAS_DATA.has(q.slug)) {
    let ok = false;
    try { ok = !!questionPage(q, { config, corridors, buildCosts, midmarket, quotes: quotesFile, providers, feed: wiseFeedData.routes, feedFile: wiseFeedData, now: NOW, site, questions, qcOpen: QC_ON }); } catch { ok = false; }
    QUESTION_HAS_DATA.set(q.slug, ok);
  }
  return QUESTION_HAS_DATA.get(q.slug);
};
function peopleAlsoAsk({ prefix, country = null, sender = null, topic = "send", limit = 4 }) {
  if (PRUNE.questions) return "";
  const live = questions.filter((q) => q.status === "live" && q.topic === topic && questionHasData(q));
  if (!live.length) return "";
  const list = relatedQuestions(live, { slug: "__people__", country, sender, topic }, limit);
  if (!list.length) return "";
  return `<h2>People also ask</h2><ul class="route-links">${list.map((q) => `<li><a href="${link(prefix, `questions/${q.slug}/`)}">${esc(q.question)}</a></li>`).join("")}</ul>`;
}

function servicesHub(prefix) {
  const groups = serviceGroups(prefix);
  return `<section class="block services-hub" aria-labelledby="services-hub-h"><div class="wrap">
<div class="section-head"><h2 id="services-hub-h">Everything SendFair does</h2><p class="lede">Free tools for sending money home and building back home. Pick one.</p></div>
<div class="svc-groups">${groups.map((g) => `<div class="svc-group"><h3>${esc(g.title)}</h3><ul class="svc-list">${g.items.map((it) => `<li><a class="svc-tile" href="${it.href}" data-svc="${it.id}"><span class="svc-name">${esc(it.name)}${it.tag ? ` <span class="svc-tag">${esc(it.tag)}</span>` : ""}</span><span class="svc-text">${esc(it.text)}</span></a></li>`).join("")}</ul></div>`).join("")}</div>
</div></section>`;
}

function quoteCheckCard(prefix, countryId) {
  if (!QC_ON) return "";
  const rel = countryId ? `quote-check/${countryId}/` : "quote-check/";
  const c = countryId ? buildCosts.countries[countryId] : null;
  const price = quoteCheckPrice(QC, c ? c.currency : "KES");
  return `<section class="block" id="quote-check-home"><div class="wrap">
<div class="section-head"><h2>Got a quote already? Check it.</h2><p class="lede">A builder's lump sum is hard to read. Send us the quote and we check it line by line against today's local prices${c ? ` in ${esc(c.name)}` : ""}: materials, trade days and the permit. Free preview, then a fixed-fee report.</p></div>
<div class="build-card" style="max-width:640px">
<span class="k">SendFair Quote Check${c ? " · " + esc(c.name) : ""}</span>
<strong>${price.currency} ${Number(price.amount).toLocaleString("en")} <span style="font:600 .8rem var(--font-body);color:var(--muted)">one-off, after a free preview</span></strong>
<span class="s">Line-by-line table, a verdict, quantity checks, questions to ask your builder, a private web report and a PDF by email. Land and the contractor's fee are not included.</span>
<p style="margin:10px 0 0"><a class="btn" href="${link(prefix, rel)}">Check my quote</a> <a class="btn btn-ghost" href="${link(prefix, rel)}#sample">See a sample</a></p>
</div>
</div></section>`;
}

function quoteCheckInlineCta(prefix, countryId) {
  if (!QC_ON) return "";
  const rel = countryId ? `quote-check/${countryId}/` : "quote-check/";
  return `<div class="build-card" style="margin:18px 0 0"><span class="k">Got a quote already?</span><strong>Check it line by line</strong><span class="s">SendFair Quote Check compares a builder's quote with the same local prices used here${countryId ? ` for ${esc(buildCosts.countries[countryId].name)}` : ""}. Free preview first.</span><p style="margin:8px 0 0"><a class="btn" href="${link(prefix, rel)}">Open Quote Check</a></p></div>`;
}

function buildTeaser(prefix, heading = "What will your house cost back home?") {
  const rates = midmarket.rates || {};
  const picks = ["nigeria", "ghana", "kenya"].filter((id) => buildCosts.countries[id]);
  const cards = picks.map((id) => {
    const est = BC.estimate(buildCosts, id, 110, 1, rates);
    if (!est) return "";
    const ph = photoOf(id, "build");
    return `<a class="build-card${ph ? " has-photo" : ""}" href="${link(prefix, `cost-to-build/${id}/`)}">${ph ? imgTag(ph.id, "wide", { alt: "", sizes: "(min-width: 1120px) 360px, (min-width: 860px) 31vw, calc(100vw - 36px)" }) : ""}<span class="k">3-bedroom bungalow, about 110 m² · ${esc(est.country.name)}</span><strong class="num">${esc(plain(R.money(est.total, est.currency)))}</strong><span class="s">Walls, roof, finishes, services, a septic tank and a boundary wall, in local currency. Land and the contractor's fee are not included.</span></a>`;
  }).join("");
  return `<section class="block" id="build-home"><div class="wrap">
<div class="section-head"><h2>${esc(heading)}</h2><p class="lede">Building is one of the main reasons people send money — and a round sum is where quotes get inflated. Price the walls, roof, finishes, trade days and the building permit before you send a lump sum. Pick the country, then switch the roof sheet, windows, doors, tiles, ceiling and paint. Land and the contractor's fee are not in the figure. Prices updated ${esc(BUILD_DATE)}.</p></div>
<div class="build-tease">${cards}</div>
${(() => { const more = Object.keys(buildCosts.countries).filter((id) => !picks.includes(id) && !HOUSE_CONVERTED.has(id)); return more.length ? `<ul class="route-links">${more.map((id) => { const est = BC.estimate(buildCosts, id, 110, 1, rates); return `<li><a href="${link(prefix, `cost-to-build/${id}/`)}">${esc(buildCosts.countries[id].name)}${est && est.total > 0 ? `: ${esc(plain(R.money(est.total, est.currency)))}` : ""}</a></li>`; }).join("")}</ul>` : ""; })()}
<p><a class="btn" href="${link(prefix, "cost-to-build/")}">Open the building calculator</a> <a class="btn btn-ghost" href="${link(prefix, "cost-to-build/")}#countries">All ${Object.keys(buildCosts.countries).length} countries</a></p>
</div></section>`;
}

// Sender-currency figure for a local amount, at the build's mid-market rates (base USD).
function fxAmount(amount, from, to) {
  const r = midmarket.rates || {};
  return r[from] > 0 && r[to] > 0 ? amount / r[from] * r[to] : null;
}
const SENDER_CURS = ["GBP", "USD", "EUR", "CAD", "AUD"];
function senderLine(amount, cur) {
  const parts = SENDER_CURS.filter((c) => c !== cur).map((c) => { const v = fxAmount(amount, cur, c); return v ? plain(R.money(Math.round(v / 10) * 10, c, 0)) : ""; }).filter(Boolean);
  return parts.join(" · ");
}

// Totals for every house size, written into the calculator page itself, so search engines and AI
// tools that do not run the calculator script still read the figures. Same receipt as the calculator.
function sizeTable(id, prefix) {
  const rates = midmarket.rates || {};
  const c = buildCosts.countries[id];
  const rows = buildCosts.houses.map((h) => ({ h, e: BC.estimate(buildCosts, id, h.m2, 1, rates) })).filter((x) => x.e && x.e.total > 0);
  if (!rows.length) return "";
  const three = rows.find((x) => x.h.id === "3");
  const sizePage = (n) => ["2", "3", "4"].includes(n) ? link(prefix, `cost-to-build/${id}/${n}-bedroom/`) : "";
  const stageList = three ? three.e.stages.filter((g) => g.cost > 0 || g.group === "Permits").map((g) => g.cost > 0 ? `<li><strong>${esc(g.group)}:</strong> ${esc(plain(R.money(g.cost, three.e.currency)))} (${Math.round(g.cost / three.e.total * 100)}%)</li>` : `<li><strong>${esc(g.group)}:</strong> no published fee, so not in the total</li>`).join("") : "";
  return `<section class="size-table" id="by-size">
<h2>What a house costs in ${esc(c.name)}, by size</h2>
<p>Bungalow on one floor, standard finish: materials, trade days and the building permit at the prices on this page, updated ${esc(BUILD_DATE)}. Land and the contractor's fee are not included. The pound, dollar, euro, Canadian dollar and Australian dollar figures use today's mid-market rate.</p>
<div class="table-wrap"><table class="rates-table"><thead><tr><th>House</th><th>Floor area</th><th>Total</th><th>Per m²</th><th>From abroad, about</th></tr></thead><tbody>
${rows.map(({ h, e }) => { const href = sizePage(h.id); const name = `${h.id}-bedroom`; return `<tr><td>${href ? `<a href="${href}">${name}</a>` : name}</td><td>${h.m2} m²</td><td class="num">${esc(plain(R.money(e.total, e.currency)))}</td><td class="num">${esc(plain(R.money(e.total / h.m2, e.currency)))}</td><td>${esc(senderLine(e.total, e.currency))}</td></tr>`; }).join("\n")}
</tbody></table></div>
${stageList ? `<p>For the 3-bedroom house, the money goes out in this order:</p><ul class="stage-list">${stageList}</ul>` : ""}
<p class="share-pic"><a href="/og/house.png?c=${id}&amp;size=story" target="_blank" rel="noopener">Get this table as a picture for WhatsApp Status</a></p>
</section>`;
}

function receiptPreview(est) {
  if (!est || !Array.isArray(est.lines)) return [];
  return est.lines.filter((l) => l.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 3).map((l) => [l.label, plain(R.money(l.cost, est.currency))]);
}

// Homepage hero: a quick house estimate by country and size, totals worked out at build time on the
// same receipt as the calculator. Only countries whose total is mostly local prices are offered here.
function houseHero(prefix, strip) {
  const rates = midmarket.rates || {};
  const ids = Object.keys(buildCosts.countries);
  const day = new Date(NOW).toISOString().slice(0, 10);
  const liveGuide = (slug) => { try { return (read("data/guides.json").articles || []).some((a) => a.slug === slug && a.status !== "draft" && !(a.publishAt && a.publishAt > day)); } catch { return false; } };
  const SMALL = { kenya: "cost-of-a-single-room-or-bedsitter-in-kenya", ghana: "cost-to-build-a-chamber-and-hall-in-ghana" };
  const data = {};
  for (const id of ids) {
    const est = buildCosts.houses.map((h) => BC.estimate(buildCosts, id, h.m2, 1, rates));
    if (!est.every((e) => e && e.total > 0)) continue;
    const cur = est[0].currency;
    const f = Object.fromEntries(SENDER_CURS.filter((x) => x !== cur).map((x) => [x, fxAmount(1, cur, x)]).filter(([, v]) => v > 0));
    data[id] = { n: buildCosts.countries[id].name, c: cur, t: est.map((e) => plain(R.money(e.total, e.currency))), v: est.map((e) => Math.round(e.total)), f, p: est.map(receiptPreview), ...(HOUSE_CONVERTED.has(id) ? { x: 1 } : {}), ...(SMALL[id] && liveGuide(SMALL[id]) ? { g: link(prefix, `guides/build-a-house/${SMALL[id]}/`) } : {}) };
  }
  const byName = (a, b) => data[a].n.localeCompare(data[b].n);
  const list = Object.keys(data).filter((id) => !data[id].x).sort(byName);
  const thin = Object.keys(data).filter((id) => data[id].x).sort(byName);
  const def = data.kenya ? "kenya" : list[0];
  const defH = buildCosts.houses.findIndex((h) => h.id === "3");
  const all = Object.keys(buildCosts.countries).length;
  const d0 = data[def];
  const preview = (d0.p && d0.p[defH]) || [];
  return `<section class="hero house-hero"><div class="wrap hero-grid">
<div class="hero-copy"><p class="hero-kicker">For Africans living abroad</p><h1 class="h1-three"><span>Build back home.</span> <span>Send money home.</span> <span>Fly home.</span></h1><p class="lede">See what your house should really cost, send money so more of it reaches your family, and find a flight home.</p>${strip}${chapterPhoto("house", "hero-photo")}</div>
<div class="hero-side"><div class="quick-house" id="sf-qh">
<label for="sf-qh-country">Where are you building?</label>
<select id="sf-qh-country">${list.map((id) => `<option value="${id}"${id === def ? " selected" : ""}>${esc(data[id].n)}</option>`).join("")}${thin.length ? `<optgroup label="Fewer local prices so far">${thin.map((id) => `<option value="${id}">${esc(data[id].n)}</option>`).join("")}</optgroup>` : ""}</select>
<div class="size-picks" id="sf-qh-size" role="group" aria-label="House size">${buildCosts.houses.map((h, i) => `<button type="button" data-i="${i}" data-size="${h.id}" aria-pressed="${i === defH}">${h.id} bed<span>${h.m2} m²</span></button>`).join("")}</div>
<p class="qh-out" aria-live="polite"><span class="k" id="sf-qh-k">${esc(buildCosts.houses[defH].name)} bungalow, about ${buildCosts.houses[defH].m2} m², ${esc(d0.n)}</span><strong class="num" id="sf-qh-total">${esc(d0.t[defH])}</strong><span class="qh-fx" id="sf-qh-fx">About ${esc(senderLine(d0.v[defH], d0.c).split(" · ").slice(0, 2).join(" · "))} at today's rate</span><span class="s">Materials, labour and the permit, standard finish. Land and the contractor's fee are extra.</span></p>
<ul class="qh-receipt" id="sf-qh-receipt">${preview.map(([name, amt]) => `<li><span>${esc(name)}</span><strong class="num">${esc(amt)}</strong></li>`).join("")}</ul>
<a class="btn" id="sf-qh-go" href="${link(prefix, `cost-to-build/${def}/`)}">See every cost line</a>
<details class="qh-budget-d"><summary>Have a budget? See what it builds</summary><div class="qh-budget"><label for="sf-qh-budget">Your budget in <span id="sf-qh-cur">${esc(d0.c)}</span></label><input id="sf-qh-budget" inputmode="decimal" autocomplete="off" placeholder="For example ${esc(Math.round(d0.v[1] / 100000) * 100000 > 0 ? (Math.round(d0.v[1] / 100000) * 100000).toLocaleString("en") : "")}"><p class="qh-bout" id="sf-qh-bout" aria-live="polite" hidden></p></div></details>
<p class="qh-more">Local prices in ${all} countries, updated ${esc(BUILD_DATE)}.${QC_ON ? ` <a href="${link(prefix, "quote-check/")}">Got a builder's quote? Check it</a>` : ""}</p>
</div>
${countryList(prefix)}
<script>(function(){var D=${JSON.stringify(data).replace(/</g, "\\u003c")},H=${JSON.stringify(buildCosts.houses.map((h) => [h.id, h.name, h.m2]))},R=${JSON.stringify(link(prefix, "cost-to-build/"))},X=${JSON.stringify(SENDER_CURS)};
var $=function(x){return document.getElementById(x);},c=$("sf-qh-country"),g=$("sf-qh-size"),bi=$("sf-qh-budget"),bo=$("sf-qh-bout"),i=${defH};if(!c||!g)return;
try{var mem=JSON.parse(localStorage.getItem("sf-house")||"null");if(mem&&D[mem.country]){c.value=mem.country;if(mem.size>=0&&mem.size<H.length)i=+mem.size;}}catch(e){}
function fmt(n,cur,r){n=r?Math.round(n/r)*r:Math.round(n);return cur+" "+n.toLocaleString("en");}
function fx(d,v){return X.filter(function(k){return d.f[k];}).slice(0,2).map(function(k){return fmt(v*d.f[k],k,10);}).join(" · ");}
function budget(){var d=D[c.value];if(!d||!bi)return;var s=String(bi.value||"").toLowerCase().replace(/[,\\s]/g,"").replace(new RegExp("^"+d.c.toLowerCase()),"");var m=s.match(/^(\\d+(?:\\.\\d+)?)(k|m|million)?$/);if(!m){bo.hidden=true;return;}
var b=parseFloat(m[1])*(m[2]==="k"?1e3:m[2]?1e6:1);if(!(b>0)){bo.hidden=true;return;}var k=-1;for(var j=0;j<d.v.length;j++)if(d.v[j]<=b)k=j;var t;
if(k<0){t="That is "+fmt(d.v[0]-b,d.c)+" short of the 1-bedroom house ("+d.t[0]+") on this receipt.";bo.innerHTML="";bo.appendChild(document.createTextNode(t));if(d.g){var a=document.createElement("a");a.href=d.g;a.textContent=c.value==="ghana"?"What a chamber and hall costs instead":"What a single room or bedsitter costs instead";bo.appendChild(document.createTextNode(" "));bo.appendChild(a);}}
else{t="Covers the "+H[k][0]+"-bedroom house ("+d.t[k]+"), with "+fmt(b-d.v[k],d.c)+" left."+(k<d.v.length-1?" The "+H[k+1][0]+"-bedroom needs "+fmt(d.v[k+1]-b,d.c)+" more.":"");bo.textContent=t+" Land and the contractor's fee are extra.";}bo.hidden=false;}
function draw(){var d=D[c.value];if(!d)return;var h=H[i];$("sf-qh-total").textContent=d.t[i];$("sf-qh-fx").textContent="About "+fx(d,d.v[i])+" at today's rate";$("sf-qh-k").textContent=h[1]+" bungalow, about "+h[2]+" m², "+d.n+(d.x?" (most of this total uses other countries' prices for now)":"");$("sf-qh-go").href=R+c.value+"/"+(h[0]==="3"?"":"?size="+h[0]);if($("sf-qh-save"))$("sf-qh-save").href=$("sf-qh-go").href;$("sf-qh-cur").textContent=d.c;bi.placeholder="For example "+(Math.round(d.v[1]/1e5)*1e5).toLocaleString("en");var rec=$("sf-qh-receipt");if(rec){rec.innerHTML=(d.p&&d.p[i]||[]).map(function(row){return "<li><span>"+row[0]+"</span><strong class=\\"num\\">"+row[1]+"</strong></li>";}).join("");}try{var prev={};try{prev=JSON.parse(localStorage.getItem("sf-house")||"null")||{};}catch(err){}localStorage.setItem("sf-house",JSON.stringify({country:c.value,size:i,total:d.t[i],name:d.n,seen:prev.seen||Date.now()}));}catch(e){}budget();}
c.addEventListener("change",draw);bi.addEventListener("input",budget);g.addEventListener("click",function(e){var b=e.target.closest("[data-i]");if(!b)return;i=+b.getAttribute("data-i");g.querySelectorAll("[data-i]").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});draw();});
g.querySelectorAll("[data-i]").forEach(function(x){x.setAttribute("aria-pressed",String(+x.getAttribute("data-i")===i));});draw();})();</script>
</div>
</div></section>`;
}

// Homepage: the same 3-bedroom house in every country, folded away under the estimate (story homepage,
// Dec 2026). One footnote instead of a label on each country. Links stay in the page for search engines.
function countryList(prefix) {
  const rates = midmarket.rates || {};
  const ids = Object.keys(buildCosts.countries).sort((a, b) => buildCosts.countries[a].name.localeCompare(buildCosts.countries[b].name));
  const rows = ids.map((id) => { const e = BC.estimate(buildCosts, id, 110, 1, rates); return e && e.total > 0 ? `<tr><td><a href="${link(prefix, `cost-to-build/${id}/`)}">${esc(buildCosts.countries[id].name)}</a>${HOUSE_CONVERTED.has(id) ? " *" : ""}</td><td class="num">${esc(plain(R.money(e.total, e.currency)))}</td></tr>` : ""; }).join("");
  const anyThin = ids.some((id) => HOUSE_CONVERTED.has(id));
  return `<details class="cg-all"><summary>The same 3-bedroom house in all ${ids.length} countries</summary>
<table class="cg-table"><thead><tr><th scope="col">Country</th><th scope="col">About 110 m², one floor</th></tr></thead><tbody>${rows}</tbody></table>
${anyThin ? `<p class="note">* Fewer local prices so far: part of this total uses prices scaled from another country.</p>` : ""}
</details>`;
}

// The story in three steps, under the homepage headline: an icon, a number and a short line each.
// Each step links to its section further down the page.
function storySteps() {
  const steps = [["#sf-qh", "Price the house", "Every cost line, in local money", ICON_HOUSE, "house"], ["#send-money", "Compare transfers", "The service that delivers the most", ICON_SEND, "money"], ["#fly-home", "Find flights", "See it built, receipt in hand", ICON_PLANE, "fly"]];
  const thumb = (k, icon) => { const c = stepPhoto(k); return c ? `<span class="j-icon j-photo">${imgTag(c.id, "card", { alt: "", sizes: "48px" })}</span>` : `<span class="j-icon">${icon}</span>`; };
  return `<ol class="journey journey-mini" aria-label="Building back home in three steps">${steps.map(([href, name, sub, icon, k], i) => `<li><a href="${href}">${thumb(k, icon)}<span class="j-txt"><strong><span class="j-n">${i + 1}.</span> ${name}</strong></span></a></li>`).join("")}</ol>`;
}
const ICON_HOUSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 11 12 4l9 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 9.5V20h13V9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const ICON_SEND = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 12h13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m13 7 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="6" r="2" fill="currentColor"/><circle cx="6" cy="18" r="2" fill="currentColor"/></svg>';
const ICON_PLANE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M21 15.5 13.5 11V5.2a1.5 1.5 0 0 0-3 0V11L3 15.5v2l7.5-2.3v3.6L8.5 20.3V22l3.5-1 3.5 1v-1.7l-2-1.5v-3.6l7.5 2.3z" fill="currentColor"/></svg>';

// Step 3: fly home to see the house. The same search box as the Book a flight page. The destination
// follows the country picked in step 1 and the starting city follows the "Sending from" in step 2.
function flyHome(prefix) {
  const first = (list) => (list && list.length ? `${list[0][1]} (${list[0][0]})` : "");
  const dest = Object.fromEntries(corridors.receivers.filter(hasFlyPage).map((r) => [r.id, first(partners.airports[r.id])]));
  const orig = Object.fromEntries(corridors.senders.map((s) => [s.id, first((partners.origins || {})[s.id])]).filter(([, v]) => v));
  const fly = Object.fromEntries(corridors.receivers.filter(hasFlyPage).map((r) => [r.id, [link(prefix, flyPath(r)), r.name]]));
  const r0 = corridors.receivers.find((r) => r.id === "kenya" && hasFlyPage(r)) || corridors.receivers.find(hasFlyPage);
  if (!r0) return "";
  const disclosure = flightsTracked
    ? "Some flight links are affiliate links: if you book, we may earn a commission at no extra cost to you. It never changes the advice."
    : "Flight links open the search sites directly. SendFair earns nothing from them.";
  return `<section class="block chapter" id="fly-home"><div class="wrap ch-grid">
<div class="ch-intro"><span class="ch-n" aria-hidden="true">3</span><p class="story-kicker">Step 3</p><h2>Find flights home</h2><p class="lede">Visit the family or see the walls go up. Search flights to the airport nearest your build.</p>
<p class="note">${esc(disclosure)}</p>${chapterPhoto("fly")}</div>
<div class="ch-tool">${flightForm(prefix, r0, { origin: orig.uk || "", dest: dest[r0.id] || "" }, { shortNote: true })}</div>
<script>(function(){var D=${JSON.stringify(dest).replace(/</g, "\\u003c")},O=${JSON.stringify(orig).replace(/</g, "\\u003c")},P=${JSON.stringify(fly).replace(/</g, "\\u003c")};
var sec=document.getElementById("fly-home");if(!sec)return;var f=sec.querySelector(".fly-form");if(!f)return;var o=f.querySelector('[name="o"]'),d=f.querySelector('[name="d"]'),r=f.querySelector('[name="r"]'),a=document.getElementById("sf-fly-country");
var hc=document.getElementById("sf-qh-country"),mf=document.getElementById("sf-mm-from"),mt=document.getElementById("sf-mm-to");var touchedO=false,touchedD=false;o.addEventListener("input",function(){touchedO=true;});d.addEventListener("input",function(){touchedD=true;if(r)r.value="fly";});
function country(id){if(!id)return;if(D[id]&&!touchedD){d.value=D[id];if(r)r.value="fly-"+id;}if(P[id]&&a){a.href=P[id][0];a.textContent="Airport pickup, a travel eSIM and money tips for "+P[id][1];}}
function sender(id){if(O[id]&&!touchedO)o.value=O[id];}
if(hc){country(hc.value);hc.addEventListener("change",function(){country(hc.value);if(mt&&mt.querySelector('[value="'+hc.value+'"]')&&mt.value!==hc.value){mt.value=hc.value;mt.dispatchEvent(new Event("change"));}});}
if(mf){sender(mf.value);mf.addEventListener("change",function(){sender(mf.value);});}})();</script>
</div></section>`;
}

function returnHouse(prefix) {
  return `<section class="block" id="sf-return-house" hidden><div class="wrap"><div class="return-house"><div><strong>Continue your house</strong><p class="note" id="sf-return-house-txt"></p></div><a class="btn" id="sf-return-house-go" href="${link(prefix, "cost-to-build/")}">Open the receipt</a></div></div></section>
<script>(function(){try{var m=JSON.parse(localStorage.getItem("sf-house")||"null");if(!m||!m.country||!m.seen||Date.now()-m.seen<60000)return;var box=document.getElementById("sf-return-house");var t=document.getElementById("sf-return-house-txt");var a=document.getElementById("sf-return-house-go");if(!box||!t||!a)return;t.textContent=(m.name||m.country)+" · last total "+(m.total||"")+". Come back when the builder sends a new quote.";a.href=${JSON.stringify(link(prefix, "cost-to-build/"))}+m.country+"/";box.hidden=false;}catch(e){}})();</script>`;
}

// Homepage: one short money section that hands over to the full comparison pages.
function moneyMini(prefix) {
  const fresh = homeCtx.rows.filter((x) => !x.stale);
  const top = fresh[0];
  const top3 = fresh.slice(0, 3);
  const routes = {};
  const tops = {};
  for (const s of corridors.senders) for (const r of corridors.receivers) {
    const key = `${s.id}-${r.id}`;
    routes[key] = link(prefix, corridorPath(s, r));
    const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
    const rows = ctx.rows.filter((x) => !x.stale).slice(0, 3);
    const all = ctx.rows.filter((x) => !x.stale), lo = all[all.length - 1], gap = all.length > 1 && lo ? all[0].gets - lo.gets : 0;
    tops[key] = { short: s.short, name: r.name, amount: plain(R.money(ctx.amount, s.currency, 0)), n: all.length, href: routes[key], rows: rows.map((x) => [x.p.name, plain(R.money(x.gets, r.currency))]), gap: gap >= 1 ? plain(R.money(gap, r.currency)) : "" };
  }
  const n = corridors.senders.length * corridors.receivers.length;
  return `<section class="block money-mini chapter chapter-alt" id="send-money"><div class="wrap ch-grid">
<div class="ch-intro"><span class="ch-n" aria-hidden="true">2</span><p class="story-kicker">Step 2</p><h2>Send the money so more of it arrives</h2><p class="lede">Every service takes a fee and a cut of the exchange rate. We rank them by what your family receives, and commissions never change the order.</p>${chapterPhoto("money")}</div>
<div class="ch-tool"><div class="mm-card">
<div class="mm-form" id="sf-mm">
<label>Sending from <select id="sf-mm-from">${corridors.senders.map((s) => `<option value="${s.id}"${s.id === homeCtx.s.id ? " selected" : ""}>${esc(s.label)}</option>`).join("")}</select></label>
<label>Sending to <select id="sf-mm-to">${corridors.receivers.map((r) => `<option value="${r.id}"${r.id === homeCtx.r.id ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
</div>
${top ? `<p class="mm-today" id="sf-mm-today">What arrives today for ${esc(plain(R.money(homeCtx.amount, homeCtx.s.currency, 0)))}:</p>
<ol class="mm-top" id="sf-mm-top">${top3.map((x) => `<li><span>${esc(x.p.name)}</span><strong class="num">${esc(plain(R.money(x.gets, homeCtx.r.currency)))}</strong></li>`).join("")}</ol>
${(() => { const lo = fresh[fresh.length - 1], gap = fresh.length > 1 && lo ? top.gets - lo.gets : 0; return `<p class="mm-gap" id="sf-mm-gap"${gap >= 1 ? "" : " hidden"}>${gap >= 1 ? `The best service delivers ${esc(plain(R.money(gap, homeCtx.r.currency)))} more than the lowest of the ${fresh.length} checked today.` : ""}</p>`; })()}
<a class="btn mm-go" id="sf-mm-more" href="${link(prefix, corridorPath(homeCtx.s, homeCtx.r))}">Compare all ${fresh.length} services, any amount</a>` : `<a class="btn mm-go" id="sf-mm-more" href="${link(prefix, "send-money-to/")}">Compare services</a>`}
</div>
<script>(function(){var T=${JSON.stringify(tops).replace(/</g, "\\u003c")};var from=document.getElementById("sf-mm-from"),to=document.getElementById("sf-mm-to");if(!from||!to)return;
try{var mem=JSON.parse(localStorage.getItem("sf-send")||"null");if(mem){if(mem.from&&from.querySelector('[value="'+mem.from+'"]'))from.value=mem.from;if(mem.to&&to.querySelector('[value="'+mem.to+'"]'))to.value=mem.to;}}catch(e){}
function save(){try{var m=JSON.parse(localStorage.getItem("sf-send")||"null")||{};m.from=from.value;m.to=to.value;localStorage.setItem("sf-send",JSON.stringify(m));}catch(e){}}
function show(){var d=T[from.value+"-"+to.value];var today=document.getElementById("sf-mm-today"),list=document.getElementById("sf-mm-top"),more=document.getElementById("sf-mm-more"),gp=document.getElementById("sf-mm-gap");if(!d||!more)return;more.href=d.href;
if(!d.rows.length){if(today)today.textContent="No online price is published for "+d.short+" to "+d.name+" yet.";if(list)list.innerHTML="";if(gp)gp.hidden=true;more.textContent="See the services on this route";return;}
if(today)today.textContent="What arrives today for "+d.amount+":";if(list)list.innerHTML=d.rows.map(function(row){return "<li><span>"+row[0]+"</span><strong class=\\"num\\">"+row[1]+"</strong></li>";}).join("");more.textContent="Compare all "+d.n+" services, any amount";if(gp){gp.hidden=!d.gap;gp.textContent=d.gap?"The best service delivers "+d.gap+" more than the lowest of the "+d.n+" checked today.":"";}}
from.addEventListener("change",function(){save();show();});to.addEventListener("change",function(){save();show();});
show();})();</script>
</div></div></section>`;
}

function regionMonth() {
  return new Date(String(buildCosts.updated || "") + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
function regionPage({ cid, c, rel, house, city, factor }) {
  const rates = midmarket.rates || {};
  const area = house ? house.m2 : 110;
  const houseName = house ? `${house.id}-bedroom` : "3-bedroom";
  const cityName = city ? city.name : "";
  const monthYear = regionMonth();
  const eco = BC.regionalEstimate(buildCosts, cid, area, 1, rates, {}, { finish: "economy" }, factor);
  const std = BC.regionalEstimate(buildCosts, cid, area, 1, rates, {}, { finish: "standard" }, factor);
  const lux = BC.regionalEstimate(buildCosts, cid, area, 1, rates, {}, { finish: "luxury" }, factor);
  if (!std || !(std.total > 0)) return;
  const prefix = "../".repeat(rel.split("/").filter(Boolean).length);
  const where = city ? cityName + ", " + c.name : c.name;
  const pct = Math.round((factor - 1) * 100);
  const cityPara = city
    ? (Math.abs(pct) <= 1
      ? `${c.name}'s published prices in this receipt are quoted for ${c.city || cityName}, so ${cityName} uses them as they are: the same quantities and the same prices, updated ${BUILD_DATE}. Other towns are adjusted against these prices.`
      : `Building in ${cityName} costs about ${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than the national average we use for ${c.name}, on the same quantities. The factor multiplies materials and labour; the permit keeps its published fee. Checked ${city.checked || buildCosts.updated}.`)
    : `A ${houseName} house is about ${area} m² on one floor. The receipt uses the same quantities in every country, so the difference between countries is the price of bags, blocks, days and the permit.`;
  let lastGroup = null, rows = "";
  for (const l of std.lines) {
    if (l.group !== lastGroup) { rows += `<tr class="group"><th colspan="4">${esc(l.group)}</th></tr>`; lastGroup = l.group; }
    const rate = l.qty > 0 && l.cost > 0 ? l.cost / l.qty : null;
    rows += `<tr><th scope="row">${esc(l.label)}</th><td>${esc(l.qtyLabel || "")}</td><td class="num">${rate ? esc(plain(R.money(rate, c.currency, Math.abs(rate) >= 100 ? 0 : 2))) : "–"}</td><td class="num">${l.cost > 0 ? esc(plain(R.money(l.cost, c.currency))) : "–"}</td></tr>`;
  }
  const materials = std.lines.filter((l) => l.cost > 0 && l.qty > 0 && l.group !== "Labour" && l.group !== "Permits").map((l) => {
    const rate = l.cost / l.qty;
    return `<tr><th scope="row">${esc(l.label)}</th><td>${esc(l.unitName || "")}</td><td class="num">${esc(plain(R.money(rate, c.currency, Math.abs(rate) >= 100 ? 0 : 2)))}</td></tr>`;
  }).join("");
  const faqs = [
    [`What does a ${houseName} house cost to build in ${where}?`, `A ${houseName} bungalow of about ${area} m² comes to ${plain(R.money(std.total, c.currency))} in the standard finish, ${plain(R.money(eco.total, eco.currency))} in economy and ${plain(R.money(lux.total, lux.currency))} in luxury. Prices updated ${BUILD_DATE}. Land and the contractor's fee are not included.`],
    [`What is included in the ${where} receipt?`, `Cement, steel, blocks, sand, ballast, roof, windows, doors, tiles, ceiling, paint, fittings, wiring, plumbing, a water tank, a septic tank, a boundary wall, a gate, the published permit fee and the trade days. Each line shows its quantity and its source.`],
    [`Why do prices differ by city?`, `The national prices in this receipt are the published figures for ${c.city || c.name}. A city factor multiplies materials and labour where a local source says costs differ; the permit keeps its published fee.${city ? ` The ${cityName} factor is ${city.factor} (${pct >= 0 ? "+" : ""}${pct}%).` : ""}`]
  ];
  const trail = [[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], [c.name, `cost-to-build/${cid}/`]];
  if (city) trail.push([cityName, `cost-to-build/${cid}/${rel.split("/")[2]}/`]);
  if (house) trail.push([`${houseName} house`, rel]);
  const h1 = house ? `Cost to build a ${houseName} house in ${where} (${monthYear})` : `Cost to build a house in ${where} (${monthYear})`;
  const title = house ? fitTitle([`Cost to build a ${houseName} house in ${where} (${new Date(NOW).getUTCFullYear()})`, `${houseName} house cost in ${where} (${new Date(NOW).getUTCFullYear()})`, `Cost to build a ${houseName} house in ${where}`], 50) + " · SendFair" : fitTitle([`Cost to build a house in ${where} (${new Date(NOW).getUTCFullYear()})`, `Cost to build a house in ${where}`], 50) + " · SendFair";
  const priced = `${house ? houseName + " house" : "House"} in ${where}: economy ${plain(R.money(eco.total, c.currency))}, standard ${plain(R.money(std.total, c.currency))}, luxury ${plain(R.money(lux.total, c.currency))}.`;
  const description = fitDescription([`${priced} Itemised receipt and material prices updated ${BUILD_DATE}.`, `${priced} Materials, labour and the permit, line by line.`, `${priced} Itemised, line by line.`, priced]);
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(h1)}</h1>
<p class="lede">${esc(cityPara)}</p>
${convertedNote(cid)}
<p class="note">This receipt is materials, trade days and the published permit. Land and the contractor's fee are not included. Trade-day rates are published typical rates, not the legal minimum wage.</p>
<div class="facts">
  <div><span class="k">Economy</span><span class="v num">${esc(plain(R.money(eco.total, c.currency)))}</span></div>
  <div><span class="k">Standard</span><span class="v num">${esc(plain(R.money(std.total, c.currency)))}</span></div>
  <div><span class="k">Luxury</span><span class="v num">${esc(plain(R.money(lux.total, c.currency)))}</span></div>
  <div><span class="k">Prices updated</span><span class="v">${esc(BUILD_DATE)}</span></div>
</div>
<p class="share-pic"><a href="/og/house.png?c=${cid}&amp;b=${house ? house.id : "3"}${city ? `&amp;city=${rel.split("/")[2]}` : ""}&amp;size=story" target="_blank" rel="noopener">Get this total as a picture for WhatsApp Status</a></p>
${buildWidget(prefix, cid, "en", { factor, size: house ? house.id : "", city: city ? rel.split("/")[2] : "" })}
${sponsorBox(cid, prefix)}
<h2>The itemised receipt</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Item</th><th scope="col">Quantity</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Amount</th></tr></thead>
<tbody>${rows}</tbody></table></div>
<h2>Materials price list</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Material</th><th scope="col">Unit</th><th scope="col" class="num">Price</th></tr></thead>
<tbody>${materials}</tbody></table></div>
${house && LAYOUTS[house.id] ? `<h2>A typical ${esc(houseName)} house: rooms and size</h2>
<p>A ${area} m² one-floor house usually fits ${esc(LAYOUTS[house.id])}. That is a guide to size, not a house plan: an architect draws your plan, a structural engineer checks it, and a soil test comes first. The plan decides the real quantities.</p>` : ""}
${HOUSE_SIZE_COUNTRIES.includes(cid) ? `<p><a class="btn btn-ghost" href="${link(prefix, `downloads/house-cost-list/${cid}/`)}">Free printable cost list for your builder</a>${GROWTH.mortgages.products.some((m) => m.country === cid) ? ` <a class="btn btn-ghost" href="${link(prefix, `guides/diaspora-mortgages/${cid}/`)}">Diaspora mortgages in ${esc(c.name)}</a>` : ""}</p>` : ""}
<h2>What is excluded</h2>
<ul class="tips">
<li>The plot of land.</li>
<li>The contractor's own fee. A published small-job allowance is shown under the receipt only when you tick it.</li>
<li>A 10% contingency, and the architect's or engineer's fee, only when ticked.</li>
<li>Appliances, a land survey, water beyond the tank, a power connection, a retaining wall on a steep plot, and borrowing costs.</li>
</ul>
<p class="note">Prices are the published figures updated ${esc(BUILD_DATE)}; confirm on the supplier's screen before you pay. The calculator above is pre-set to ${esc(where)}${house ? ` and a ${houseName} house` : ""}.</p>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>`;
  const ogHouse = `/og/house.png?c=${cid}${house ? `&b=${house.id}` : "&b=3"}${city ? `&city=${rel.split("/")[2]}` : ""}`;
  write(rel + "index.html", page({ prefix, canonical: rel, buildPage: true, rank: false, og: ogHouse, title, description, jsonld: [faqLd(faqs), crumbs(trail), appLd(`House calculator for ${where}`, `${site}/${rel}`, `Estimate a simple house in ${where}.`)], body }));
  urls.push(rel);
}
function writeRegionPages() {
  const sizes = [2, 3, 4].map((n) => buildCosts.houses.find((h) => h.id === String(n))).filter(Boolean);
  for (const cid of Object.keys(buildCosts.countries)) {
    const c = buildCosts.countries[cid];
    for (const h of sizes) regionPage({ cid, c, rel: `cost-to-build/${cid}/${h.id}-bedroom/`, house: h, city: null, factor: 1 });
  }
  for (const cid of Object.keys(regionalFactors.countries || {})) {
    const c = buildCosts.countries[cid];
    if (!c) continue;
    for (const [slug, city] of Object.entries((regionalFactors.countries[cid] || {}).cities || {})) {
      if (!(city.factor > 0)) continue;
      regionPage({ cid, c, rel: `cost-to-build/${cid}/${slug}/`, house: null, city, factor: city.factor });
      for (const h of sizes) regionPage({ cid, c, rel: `cost-to-build/${cid}/${slug}/${h.id}-bedroom/`, house: h, city, factor: city.factor });
    }
  }
}
// /embed/: a free rate widget for diaspora blogs, associations and churches. The configurator builds an
// <iframe> to /embed/widget/ (rendered by the Worker) plus a plain "Powered by SendFair" link outside it.
function writeEmbedPage() {
  const rel = "embed/";
  const prefix = "../";
  const routes = [];
  for (const S of corridors.senders) for (const Rr of corridors.receivers) {
    const k = `${S.id}-${Rr.id}`;
    if ((quotes[k] || []).length) routes.push({ k, label: `${S.label} to ${Rr.name}`, cur: S.currency, def: (config.defaultAmounts || {})[S.currency] || 250 });
  }
  if (!routes.length) return;
  const first = routes.find((r) => r.k === "uk-nigeria") || routes[0];
  const faqs = [
    ["Are the widgets free?", "Yes. Copy the code into any page that accepts HTML. Keep the line under the widget that links to SendFair."],
    ["Where do the house figures come from?", `From the SendFair house calculator: published local prices for cement, steel, blocks, roofing, finishes, trade days and the permit, updated ${BUILD_DATE}, on a standard one-floor bungalow. Land and the contractor's fee are not included. Countries with fewer local prices say so in the widget.`],
    ["Do they track my visitors?", "No. The widgets load no third-party scripts, cookies or trackers. SendFair counts how many times each widget loads on each website, from the browser's referrer, so we know who uses it."],
    ["How fresh are the rates?", `The widget shows the same ranking as the route page: the three services that deliver the most money home after fees, with the time the prices were checked. It refreshes at least every ${15} minutes.`],
    ["Can I change the route later?", "Yes. Change route, amount or theme in the address inside the code, or make a new code here."]
  ];
  const opts = routes.map((r) => `<option value="${esc(r.k)}" data-def="${r.def}" data-cur="${esc(r.cur)}"${r.k === first.k ? " selected" : ""}>${esc(r.label)}</option>`).join("");
  const houseIds = Object.keys(buildCosts.countries).sort((x, y) => (HOUSE_CONVERTED.has(x) - HOUSE_CONVERTED.has(y)) || buildCosts.countries[x].name.localeCompare(buildCosts.countries[y].name));
  const houseOpts = houseIds.map((id) => `<option value="${esc(id)}"${id === "kenya" ? " selected" : ""}>${esc(buildCosts.countries[id].name)}</option>`).join("");
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["Free widgets", rel]])}
<h1>Free widgets for your website: house costs and money transfer rates</h1>
<p class="lede">Two free widgets for diaspora blogs, associations, churches, architects and property sites. One shows what a house costs to build back home, by country and size. The other shows which services send the most money home today. Both are free, carry no trackers and update themselves.</p>
<h2 id="house">House cost widget</h2>
<p>Shows what a bungalow costs to build in each of 17 African countries, from 1 to 5 bedrooms: materials, labour and the permit, with the total in pounds and dollars. Your readers can switch country and size, and open every line on SendFair.</p>
<div class="embed-config" id="sf-embed-house">
  <div class="build-controls">
    <label>Country <select id="eh-country">${houseOpts}</select></label>
    <label>House size <select id="eh-size">${["1", "2", "3", "4", "5"].map((n) => `<option value="${n}"${n === "3" ? " selected" : ""}>${n} bedroom${n === "1" ? "" : "s"}</option>`).join("")}</select></label>
    <label>Theme <select id="eh-theme"><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label>Width (px) <input id="eh-width" type="number" min="240" max="600" step="10" value="360" inputmode="numeric"></label>
  </div>
  <h3>Preview</h3>
  <div id="eh-preview" style="max-width:360px"></div>
  <h3>Your code</h3>
  <p id="eh-code-help"><label for="eh-code">Paste this code where you want the widget to appear.</label></p>
  <textarea id="eh-code" aria-describedby="eh-code-help" rows="7" readonly style="width:100%;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace"></textarea>
  <p><button type="button" class="btn" id="eh-copy">Copy the code</button> <span id="eh-msg" aria-live="polite"></span></p>
</div>
<h2 id="rates">Money transfer rate widget</h2>
<p>Show your readers which services send the most money home today. The widget lists the top three services for a route and amount, after fees, with the time the prices were checked and a link to compare every service. It is free for blogs, associations, churches and community sites.</p>
<div class="embed-config" id="sf-embed">
  <div class="build-controls">
    <label>Route <select id="em-route">${opts}</select></label>
    <label>Default amount <input id="em-amount" type="number" min="10" max="1000000" step="1" value="${first.def}" inputmode="numeric"></label>
    <label>Theme <select id="em-theme"><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label>Width (px) <input id="em-width" type="number" min="240" max="600" step="10" value="360" inputmode="numeric"></label>
  </div>
  <h3>Preview</h3>
  <div id="em-preview" style="max-width:360px"></div>
  <h3 id="em-code-h">Your code</h3>
  <p id="em-code-help"><label for="em-code">Paste this code where you want the widget to appear.</label></p>
  <textarea id="em-code" aria-describedby="em-code-help" rows="7" readonly style="width:100%;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace"></textarea>
  <p><button type="button" class="btn" id="em-copy">Copy the code</button> <span id="em-msg" aria-live="polite"></span></p>
</div>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>
<script>(function(){
var site=${JSON.stringify(site)},H="hr"+"ef",$=function(i){return document.getElementById(i)};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function clamp(v,a,b,d){v=Math.round(Number(v));return isFinite(v)&&v>=a&&v<=b?v:d}
function code(){
  var o=$("em-route").selectedOptions[0],route=o.value,label=o.textContent,parts=route.split("-");
  var amount=clamp($("em-amount").value,10,1000000,Number(o.getAttribute("data-def"))||250);
  var theme=$("em-theme").value==="dark"?"dark":"light",w=clamp($("em-width").value,240,600,360);
  var src=site+"/embed/widget/?route="+route+"&amount="+amount+"&theme="+theme;
  var page=site+"/send-money/"+parts[0]+"-to-"+parts[1]+"/";
  return {src:src,w:w,html:'<div class="sendfair-widget" style="max-width:'+w+'px">\\n<iframe src="'+esc(src)+'" title="'+esc("Money transfer rates, "+label)+'" width="'+w+'" height="300" loading="lazy" style="border:0;width:100%;max-width:'+w+'px;height:300px"></iframe>\\n<p style="margin:4px 0 0;font:12px/1.4 system-ui,sans-serif">Powered by <a '+H+'="'+esc(page)+'">SendFair</a>: compare money transfers to '+esc(label.split(" to ")[1]||"Africa")+'</p>\\n</div>'};
}
var t;function draw(){clearTimeout(t);t=setTimeout(function(){var c=code();$("em-code").value=c.html;var p=$("em-preview");p.style.maxWidth=c.w+"px";p.innerHTML=c.html;},200)}
$("em-route").addEventListener("change",function(){var o=this.selectedOptions[0];$("em-amount").value=o.getAttribute("data-def")||250;draw()});
["em-amount","em-theme","em-width"].forEach(function(i){$(i).addEventListener("input",draw);$(i).addEventListener("change",draw)});
$("em-copy").addEventListener("click",function(){var v=$("em-code").value;function ok(){$("em-msg").textContent="Copied."}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(ok).catch(function(){$("em-code").select();document.execCommand("copy");ok()});else{$("em-code").select();document.execCommand("copy");ok()}});
draw();
})();</script>
<script>(function(){
var site=${JSON.stringify(site)},H="hr"+"ef",$=function(i){return document.getElementById(i)};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function clamp(v,a,b,d){v=Math.round(Number(v));return isFinite(v)&&v>=a&&v<=b?v:d}
function code(){
  var o=$("eh-country").selectedOptions[0],c=o.value,name=o.textContent,b=$("eh-size").value;
  var theme=$("eh-theme").value==="dark"?"dark":"light",w=clamp($("eh-width").value,240,600,360);
  var src=site+"/embed/house/?c="+c+"&b="+b+"&theme="+theme;
  var ht=w<320?370:330;
  var page=site+"/cost-to-build/"+c+"/";
  return {w:w,html:'<div class="sendfair-widget" style="max-width:'+w+'px">\\n<iframe src="'+esc(src)+'" title="'+esc("Cost to build a house in "+name)+'" width="'+w+'" height="'+ht+'" loading="lazy" style="border:0;width:100%;max-width:'+w+'px;height:'+ht+'px"></iframe>\\n<p style="margin:4px 0 0;font:12px/1.4 system-ui,sans-serif">House costs by <a '+H+'="'+esc(page)+'">SendFair: cost to build a house in '+esc(name)+'</a></p>\\n</div>'};
}
var t;function draw(){clearTimeout(t);t=setTimeout(function(){var c=code();$("eh-code").value=c.html;var p=$("eh-preview");p.style.maxWidth=c.w+"px";p.innerHTML=c.html;},200)}
["eh-country","eh-size","eh-theme","eh-width"].forEach(function(i){$(i).addEventListener("input",draw);$(i).addEventListener("change",draw)});
$("eh-copy").addEventListener("click",function(){var v=$("eh-code").value;function ok(){$("eh-msg").textContent="Copied."}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(ok).catch(function(){$("eh-code").select();document.execCommand("copy");ok()});else{$("eh-code").select();document.execCommand("copy");ok()}});
draw();
})();</script>`;
  write(rel + "index.html", page({
    prefix, canonical: rel, rank: false, og: "home",
    title: `Free house cost and money transfer widgets for your website · ${config.siteName}`,
    description: "Free widgets for diaspora sites: what a house costs to build in 17 African countries, and the services sending the most money home today. No trackers.",
    jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Free widgets", rel]])],
    body
  }));
  urls.push(rel);
}
function pct(v) { return (v * 100).toFixed(2) + "%"; }
function reportBarSvg(sorted) {
  const W = 880, H = 240, padL = 20, padB = 28;
  const step = (W - padL * 2) / sorted.length;
  const max = Math.max(...sorted.map((x) => x.avg)) || 1;
  const bars = sorted.map((x, i) => {
    const h = Math.max(2, (x.avg / max) * (H - padB - 20));
    return `<rect x="${(padL + i * step).toFixed(1)}" y="${(H - padB - h).toFixed(1)}" width="${Math.max(2, step - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${i === 0 ? "#0b6e4f" : i === sorted.length - 1 ? "#b0522a" : "#1b2470"}"><title>${esc(x.name)}: ${pct(x.avg)}</title></rect>`;
  }).join("");
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average best cost by corridor, ranked">${bars}<text x="${padL}" y="${H - 8}" font-size="11" fill="#5c6287">${esc(sorted[0].name)} (cheapest)</text><text x="${W - padL}" y="${H - 8}" text-anchor="end" font-size="11" fill="#5c6287">${esc(sorted[sorted.length - 1].name)} (dearest)</text></svg></figure>`;
}
function reportLineSvg(series) {
  const W = 880, H = 200, pad = 30;
  const vals = series.map((x) => x.index);
  const max = Math.max(...vals), min = Math.min(...vals);
  const y = (v) => H - pad - ((v - min) / Math.max(1e-9, max - min)) * (H - pad * 2);
  const x = (i) => pad + (i / Math.max(1, series.length - 1)) * (W - pad * 2);
  const pts = series.map((s, i) => `${x(i).toFixed(1)},${y(s.index).toFixed(1)}`).join(" ");
  const dots = series.map((s, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(s.index).toFixed(1)}" r="3" fill="#f6b52b"><title>${esc(s.label)}: ${pct(s.index)}</title></circle>`).join("");
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Index over time"><polyline points="${pts}" fill="none" stroke="#1b2470" stroke-width="2.5"/>${dots}<text x="${pad}" y="${H - 8}" font-size="11" fill="#5c6287">${esc(series[0].label)}</text><text x="${W - pad}" y="${H - 8}" text-anchor="end" font-size="11" fill="#5c6287">${esc(series[series.length - 1].label)}</text></svg></figure>`;
}
function reportCsv(r) {
  const head = ["Route", "From", "To", "Typical amount", "Currency", "Days", "Average best cost %", "Best cost %", "MoM change (pp)", "Cheapest provider", "Times first", "In index"];
  const rows = r.all.map((x) => [x.name, x.from, x.to, x.amount, x.currency, x.days, (x.avg * 100).toFixed(2), (x.best * 100).toFixed(2), x.mom == null ? "" : (x.mom * 100).toFixed(2), x.cheapest ? x.cheapest.name : "", x.cheapest ? x.cheapest.count + "/" + x.days : "", x.thin ? "no (too few days)" : "yes"]);
  const cell = (c) => `"${String(c).replace(/"/g, '""')}"`;
  return "Source: SendFair (sendfair.africa) — CC BY 4.0\n" + [head, ...rows].map((row) => row.map(cell).join(",")).join("\n") + "\n";
}
function writeReports() {
  const currentMonth = process.env.SF_REPORT_MONTH || new Date(NOW).toISOString().slice(0, 7);
  const reports = buildReports({ history, config, quotes, corridors: { senders: corridors.senders, receivers: corridors.receivers }, providers, midmarket, currentMonth });
  const latest = reports[reports.length - 1];
  const series = reports.map((r) => ({ month: r.month, label: r.label, index: r.index }));
  const indexBody = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav("../", [[config.siteName, ""], ["Remittance Cost Index", "reports/"]])}
<h1>SendFair Remittance Cost Index</h1>
<p class="lede">A monthly, citable measure of what a typical transfer to Africa actually costs after the fee and the exchange-rate margin, built from the rates we check every day. Published under CC BY 4.0; please cite “Source: SendFair (sendfair.africa)”.</p>
${latest ? `<h2>Latest: ${esc(latest.label)}</h2><p>${esc(reportSummary(latest))}</p><p><a class="btn" href="${link("../", `reports/${latest.month}/`)}">Open the ${esc(latest.label)} report</a></p>${(() => { const [yy, mm] = latest.month.split("-").map(Number); const next = new Date(Date.UTC(yy, mm, 1)), after = new Date(Date.UTC(yy, mm + 1, 1)); const f = (d, o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o }); return `<p class="note">The ${f(next, { month: "long", year: "numeric" })} index comes out once that month closes, from ${f(after, { day: "numeric", month: "long", year: "numeric" })}.</p>`; })()}` : "<p>No complete month of data yet. The first report appears on the 1st of the next month.</p>"}
${reports.length ? `<h2>All months</h2>
<ul class="route-links">${reports.slice().reverse().map((r) => `<li><a href="${link("../", `reports/${r.month}/`)}">${esc(r.label)} — ${pct(r.index)}</a></li>`).join("")}</ul>` : ""}
${reports.length > 1 ? `<h2>The index over time</h2>${reportLineSvg(series)}` : ""}
${(() => { const wb = latest ? latest.wbLabel : ((config.regionalAverageCost || {}).label || ""); return `<p class="note">${latest ? `The World Bank comparison uses ${esc(wb)}` : `Each monthly report will be compared with ${wb ? "the " + esc(wb) : "the World Bank's Remittance Prices Worldwide data"}`}: <a href="https://remittanceprices.worldbank.org/" target="_blank" rel="noopener">remittanceprices.worldbank.org</a>.</p>`; })()}
</div></div></section>`;
  // Until the first monthly report exists the index page has nothing to cite, so it stays out of search and the sitemap.
  write("reports/index.html", page({ prefix: "../", canonical: "reports/", noindex: !latest, rank: false, og: "home", title: `Remittance Cost Index · ${config.siteName}`, description: "A monthly measure of what it costs to send money to Africa, built from the rates and fees SendFair checks each day. Free to reuse under CC BY 4.0.", jsonld: [crumbs([[config.siteName, ""], ["Remittance Cost Index", "reports/"]])], body: indexBody }));
  if (latest) urls.push("reports/");
  for (const r of reports) {
    const rel = `reports/${r.month}/`;
    const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav("../../", [[config.siteName, ""], ["Remittance Cost Index", "reports/"], [r.label, rel]])}
<h1>SendFair Remittance Cost Index: ${esc(r.label)}</h1>
<p class="lede">${esc(reportSummary(r))}</p>
<div class="facts">
  <div><span class="k">Corridors ranked</span><span class="v num">${r.sorted.length}</span></div>
  <div><span class="k">Average best cost</span><span class="v num">${pct(r.index)}</span></div>
  <div><span class="k">Cheapest</span><span class="v">${r.bestCorridor ? esc(r.bestCorridor.name) + " · " + pct(r.bestCorridor.avg) : "–"}</span></div>
  <div><span class="k">World Bank SSA</span><span class="v num">${pct(r.wbPct)}</span></div>
</div>
<h2>Cost by corridor</h2>
<p class="note">Ranked from cheapest to dearest. Each bar is a corridor's average of the best available total cost on the days we checked.</p>
${reportBarSvg(r.sorted)}
${reports.length > 1 ? `<h2>The index over time</h2>${reportLineSvg(series)}` : ""}
<h2>The 10 cheapest corridors</h2>
<ul class="route-links">${r.cheapest10.map((x) => `<li>${esc(x.name)} — ${pct(x.avg)}</li>`).join("")}</ul>
<h2>The 10 most expensive corridors</h2>
<ul class="route-links">${r.expensive10.map((x) => `<li>${esc(x.name)} — ${pct(x.avg)}</li>`).join("")}</ul>
<h2>Every corridor</h2>
<div class="table-wrap"><table class="rates-table"><thead><tr><th scope="col">Corridor</th><th scope="col" class="num">Avg best</th><th scope="col" class="num">Best day</th><th scope="col" class="num">MoM</th><th scope="col">Cheapest</th><th scope="col" class="num">First</th></tr></thead><tbody>${r.all.map((x) => `<tr><th scope="row">${esc(x.name)}${x.thin ? " *" : ""}</th><td class="num">${pct(x.avg)}</td><td class="num">${pct(x.best)}</td><td class="num">${x.mom == null ? "–" : (x.mom >= 0 ? "+" : "") + (x.mom * 100).toFixed(2)}</td><td>${x.cheapest ? esc(x.cheapest.name) : "–"}</td><td class="num">${x.cheapest ? x.cheapest.count + "/" + x.days : "–"}</td></tr>`).join("")}</tbody></table></div>
<p class="note">${r.all.length > r.sorted.length ? `* Checked on fewer than ${r.minDays} days, so left out of the index, the rankings and the chart. ` : ""}“Avg best” is the average, over the days we checked, of the best total cost for the route's typical amount. “First” counts the days the cheapest service was first or joint first. World Bank comparison: ${esc(r.wbLabel)} — <a href="https://remittanceprices.worldbank.org/" target="_blank" rel="noopener">remittanceprices.worldbank.org</a>. Days covered: ${esc(r.firstDay)} to ${esc(r.lastDay)}.${r.excludedDays ? ` ${r.excludedDays} corridor-day${r.excludedDays === 1 ? "" : "s"} where the best quote came out above our reference mid-market rate were left out: that points to a gap in the reference rate that day, not a real saving.` : ""}</p>
<h2>Download</h2>
<p><a class="btn" href="${link("../../", `reports/${r.month}.csv`)}">Download the table (CSV)</a> · CC BY 4.0 · Source: SendFair (sendfair.africa).</p>
</div></div></section>`;
    const jsonld = [
      { "@context": "https://schema.org", "@type": "Dataset", name: `SendFair Remittance Cost Index ${r.label}`, description: reportSummary(r), temporalCoverage: `${r.firstDay}/${r.lastDay}`, license: "https://creativecommons.org/licenses/by/4.0/", creator: { "@type": "Organization", name: config.siteName, url: site + "/" }, distribution: [{ "@type": "DataDownload", contentUrl: `${site}/reports/${r.month}.csv`, encodingFormat: "text/csv" }] },
      { "@context": "https://schema.org", "@type": "Article", headline: `SendFair Remittance Cost Index: ${r.label}`, datePublished: r.published, dateModified: r.published, author: { "@type": "Organization", name: config.siteName, url: site + "/" }, publisher: { "@type": "Organization", name: config.siteName, url: site + "/" }, mainEntityOfPage: `${site}/${rel}` },
      crumbs([[config.siteName, ""], ["Remittance Cost Index", "reports/"], [r.label, rel]])
    ];
    write(rel + "index.html", page({ prefix: "../../", canonical: rel, rank: false, og: "home", title: `Remittance Cost Index: ${r.label} · ${config.siteName}`, description: `Average and best transfer cost by corridor for ${r.label}, month-on-month change, the cheapest provider per corridor, and the World Bank comparison. CC BY 4.0.`, jsonld, body }));
    write(`reports/${r.month}.csv`, reportCsv(r));
    urls.push(rel);
  }
  return reports;
}
// ---------- French pages ----------
// The same data and ranking as the English pages; only the copy and the money format change.
const FR_RECEIVERS = new Set(["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda", "morocco"]);
const frRouteRel = (s, r) => `fr/send-money/${s.id}-to-${r.id}/`;
const frHubRel = (r) => `fr/send-money-to/${r.id}/`;
const frRateRel = (s, r) => `fr/rates/${s.currency.toLowerCase()}-to-${r.currency.toLowerCase()}/`;
// French rate pages exist only for these senders' currencies. Page generation and the English
// pages' hreflang alternates both use this, so an alternate never points at a page that isn't built.
const FR_RATE_SENDER_CURRENCIES = new Set(["EUR", "CAD", "USD"]);
const hasFrRatePage = (s, r) => FR_RECEIVERS.has(r.id) && FR_RATE_SENDER_CURRENCIES.has(s.currency);
const rateFr = (v) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 4 });
const frLd = (items) => items.filter(Boolean).map((x) => ({ ...x, inLanguage: "fr" }));
const frPayout = (key) => t("route." + ({ bank: "payoutBank", mobile: "payoutMobile", cash: "payoutCash" }[key] || "payoutBank"));
const frSender = (s) => t(`names.senders.${s.id}`) || s.label;
const frReceiver = (r) => t(`names.receivers.${r.id}`) || r.name;
// "Du Royaume-Uni vers le Sénégal", "De l'Europe vers le Mali": link and breadcrumb labels.
const frPair = (s, r) => capFirst(frGrammar(`de ${frSender(s)} vers ${frReceiver(r)}`));
const frPayoutText = (r, k, v) => t(`names.payout.${r.id}.${k}`) || v;

// French interactive comparer: re-ranks with rank.js (window.SFRank) and the same data files as app.js.
const FR_CMP_JS = "(function(){\nvar C=window.SF_FR_CMP,H=\"hr\"+\"ef\",R,S={},box=document.getElementById(\"sf-fr-cmp\"),inp=document.getElementById(\"sf-fr-amount\"),tb=document.getElementById(\"sf-fr-rows\"),forEl=document.getElementById(\"sf-fr-for\"),msg=document.getElementById(\"sf-fr-msg\"),loading=null,tm;\nif(!C||!box||!inp||!tb)return;\nfunction esc(s){return String(s==null?\"\":s).replace(/[&<>\"']/g,function(c){return{\"&\":\"&amp;\",\"<\":\"&lt;\",\">\":\"&gt;\",'\"':\"&quot;\",\"'\":\"&#39;\"}[c]})}\nfunction num(v,d){return Number(v).toLocaleString(\"fr-FR\",{minimumFractionDigits:d,maximumFractionDigits:d}).replace(/[\u202f\u00a0]/g,\" \")}\nfunction money(v,cur,d){if(d==null)d=Math.abs(v)>=1000?0:2;return num(v,d)+\" \"+(C.symbols[cur]||cur)}\nfunction rate(v){return Number(v).toLocaleString(\"fr-FR\",{maximumFractionDigits:4}).replace(/[\u202f\u00a0]/g,\" \")}\nfunction when(iso){var d=new Date(iso);return isNaN(d)?\"\":d.toLocaleDateString(\"fr-FR\",{day:\"numeric\",month:\"short\",hour:\"2-digit\",minute:\"2-digit\",timeZone:\"UTC\"})}\nfunction go(p){return C.track?C.root+\"go/\"+encodeURIComponent(p.id)+\"?r=\"+encodeURIComponent(C.route):String(p.affiliateUrl||p.website||\"\").replace(\"{route}\",C.route)}\nfunction get(p){return fetch(C.root+p,{cache:\"no-cache\"}).then(function(r){if(!r.ok)throw new Error(p);return r.json()})}\nfunction load(){\n  if(loading)return loading;\n  R=window.SFRank;\n  loading=Promise.all([get(\"data/quotes.json\"),get(\"data/wise-feed.json\").catch(function(){return{routes:{}}}),get(\"data/providers.json\"),get(\"data/midmarket.json\")]).then(function(a){\n    S.list=(a[0].quotes||{})[C.route]||[];S.feed=((a[1]||{}).routes||{})[C.route]||null;S.tiers=((a[1]||{}).tiers||{})[C.route]||null;S.prov={};(a[2].providers||[]).forEach(function(p){S.prov[p.id]=p});S.mid=a[3];\n  });\n  return loading;\n}\nfunction render(amount){\n  var cfg=(window.SF&&SF.config)||{},p=C.route.split(\"-\");\n  var rows=R.rank({list:S.list,feed:S.feed,feedTiers:S.tiers,country:C.iso2,sharedCurrency:!!C.shared,providers:S.prov,amount:amount,payout:\"all\",payIn:\"all\",promo:false,mid:R.midRate(S.mid,C.sc,C.rc),now:Date.now(),staleH:cfg.staleAfterHours||36,hideH:cfg.hideAfterHours||72,handLockH:cfg.preferAutoAfterHours||cfg.handLockHours||6,refAmount:(cfg.defaultAmounts||{})[C.sc]});\n  var top=null;for(var i=0;i<rows.length;i++)if(!rows[i].stale){top=rows[i];break}\n  tb.innerHTML=rows.map(function(x){return '<tr><th scope=\"row\">'+esc(x.p.name)+'</th><td class=\"num'+(x===top?\" top\":\"\")+'\">'+esc(money(x.gets,C.rc))+'</td><td>'+(x.ev.fee<0.005?esc(C.txt.sansFrais):esc(money(x.ev.fee,C.sc,2)))+'</td><td class=\"num\">'+esc(rate(x.ev.rate))+'</td><td>'+esc(x.stale?C.txt.notRechecked:when(x.q.checkedAt))+'</td><td><a class=\"go\" '+H+'=\"'+esc(go(x.p))+'\" target=\"_blank\" rel=\"sponsored nofollow noopener\" aria-label=\"'+esc(C.txt.goAria.replace(\"{name}\",x.p.name))+'\">'+esc(C.txt.goLabel)+'</a></td></tr>'}).join(\"\");\n  forEl.textContent=C.txt.tableFor.replace(\"{amount}\",money(amount,C.sc,amount%1?2:0));\n}\nfunction update(){\n  var v=parseFloat(String(inp.value).replace(\",\",\".\"));\n  if(!(v>=1&&v<=1000000)){msg.textContent=C.txt.invalid;return}\n  msg.textContent=C.txt.updating;\n  load().then(function(){render(v);msg.textContent=\"\";try{var u=new URL(location.href);if(v===C.amount)u.searchParams.delete(\"montant\");else u.searchParams.set(\"montant\",String(v));history.replaceState(null,\"\",u)}catch(e){}}).catch(function(){msg.textContent=\"\"});\n}\ninp.addEventListener(\"input\",function(){clearTimeout(tm);tm=setTimeout(update,300)});\nbox.addEventListener(\"click\",function(e){var b=e.target.closest(\"[data-amt]\");if(!b)return;inp.value=b.getAttribute(\"data-amt\");update()});\nfunction start(){var q=new URLSearchParams(location.search).get(\"montant\")||new URLSearchParams(location.search).get(\"amount\");if(q&&parseFloat(q)>0&&parseFloat(q)!==C.amount){inp.value=q;update()}}\nif(document.readyState===\"loading\")document.addEventListener(\"DOMContentLoaded\",start);else start();\n})();";
function frRoutePage(s, r, rel) {
  const prefix = "../".repeat(rel.split("/").filter(Boolean).length);
  const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
  const fresh = ctx.rows.filter((x) => !x.stale);
  const top = fresh[0] || null;
  const trail = [[config.siteName, ""], [`Envoyer vers ${frReceiver(r)}`, frHubRel(r)], [frPair(s, r), rel]];
  const faqs = [
    [t("route.faqBestQ", { to: frReceiver(r) }), top ? t("route.faqBestA", { date: dateFr(quotesFile.updatedAt), best: top.p.name, gets: moneyFr(top.gets, r.currency), amount: moneyFr(ctx.amount, s.currency, 0) }) : t("route.faqCostA", { to: frReceiver(r) })],
    [t("route.faqCostQ", { to: frReceiver(r) }), t("route.faqCostA", { to: frReceiver(r) })],
    [t("route.faqTimeQ", { to: frReceiver(r) }), t("route.faqTimeA", { to: frReceiver(r) })],
    [t("route.faqSafeQ", { to: frReceiver(r) }), t("route.faqSafeA", { to: frReceiver(r) })]
  ];
  const routeKey = `${s.id}-${r.id}`;
  const goHref = (p) => (config.trackClicks && !DEMO ? `${prefix}go/${encodeURIComponent(p.id)}?r=${encodeURIComponent(routeKey)}` : (p.affiliateUrl || p.website || "").replace("{route}", routeKey));
  const checkedFr = (x) => (x.stale ? t("route.notRechecked") : dateFr(x.q.checkedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }));
  // Same markup as the French comparer script below renders in the browser.
  const rows = ctx.rows.map((x) => `<tr><th scope="row">${esc(x.p.name)}</th><td class="num${x === top ? " top" : ""}">${esc(moneyFr(x.gets, r.currency))}</td><td>${x.ev.fee < 0.005 ? t("route.sansFrais") : esc(moneyFr(x.ev.fee, s.currency, 2))}</td><td class="num">${esc(rateFr(x.ev.rate))}</td><td>${esc(checkedFr(x))}</td><td><a class="go" href="${esc(goHref(x.p))}" target="_blank" rel="sponsored nofollow noopener" aria-label="${esc(t("route.goAria", { name: x.p.name }))}">${t("route.goLabel")}</a></td></tr>`).join("");
  const quick = ((config.quickAmounts || {})[s.currency] || []);
  const frCmpConf = {
    route: routeKey, sc: s.currency, rc: r.currency, iso2: r.iso2, shared: SHARED_CUR.has(r.currency), amount: ctx.amount, root: prefix, track: !!(config.trackClicks && !DEMO),
    symbols: FR.money, from: "depuis " + frSender(s),
    txt: { sansFrais: t("route.sansFrais"), notRechecked: t("route.notRechecked"), goLabel: t("route.goLabel"), goAria: t("route.goAria", { name: "{name}" }), tableFor: t("route.tableForLive", { amount: "{amount}", from: "depuis " + frSender(s) }), invalid: t("route.amountInvalid"), updating: t("route.updating") }
  };
  const payouts = Object.entries(r.payout || {}).map(([k, v]) => `<li><span>${esc(frPayout(k))}</span><span>${esc(frPayoutText(r, k, v))}</span></li>`).join("");
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(t("route.heading", { from: frSender(s), to: frReceiver(r) }))}</h1>
<p class="lede">${esc((fresh.length || ctx.rows.length) === 1 ? t("route.ledeOne", { currency: r.currency }) : t("route.lede", { n: fresh.length || ctx.rows.length, currency: r.currency }))}</p>
${ctx.rows.length ? `<form class="fr-cmp" id="sf-fr-cmp" onsubmit="return false" style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;margin:14px 0">
<label style="display:grid;gap:4px;font-weight:650">${t("route.amountLabel")} <span style="display:flex;align-items:center;gap:6px"><input id="sf-fr-amount" type="number" inputmode="decimal" min="1" max="1000000" step="any" value="${ctx.amount}" aria-describedby="sf-fr-hint" style="font:650 1.1rem inherit;min-height:44px;width:9em;padding:6px 10px;border-radius:12px;border:1.5px solid var(--line)"> <span>${esc(FR.money[s.currency] || s.currency)}</span></span></label>
<span class="chips" style="display:flex;flex-wrap:wrap;gap:6px">${quick.map((a) => `<button type="button" class="chip" data-amt="${a}">${esc(moneyFr(a, s.currency, 0))}</button>`).join("")}</span>
<small id="sf-fr-hint" style="flex-basis:100%;color:var(--muted)">${esc(t("route.amountHint", { sc: s.currency }))}</small>
</form>
<p><span id="sf-fr-for">${esc(t("route.tableForLive", { amount: moneyFr(ctx.amount, s.currency, 0), from: "depuis " + frSender(s) }))}</span> ${esc(t("common.ratesChecked", { date: dateFr(quotesFile.updatedAt) }))} <span id="sf-fr-msg" aria-live="polite"></span></p>` : ""}
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">${t("route.tableService")}</th><th scope="col" class="num">${t("route.tableGets")}</th><th scope="col">${t("route.tableFee")}</th><th scope="col" class="num">${t("route.tableRate")}</th><th scope="col">${t("route.tableChecked")}</th><th scope="col"><span class="sr-only">${t("route.tableGo")}</span></th></tr></thead>
<tbody id="sf-fr-rows">${rows}</tbody></table></div>
${ctx.rows.length ? `<script>window.SF_FR_CMP=${JSON.stringify(frCmpConf).replace(/</g, "\\u003c")};</script>
<script>${FR_CMP_JS}</script>` : ""}
<p class="note">${esc(t("route.staleNote"))}</p>
<h2>${esc(t("route.howToSend", { from: frSender(s), to: frReceiver(r) }))}</h2>
<ol class="howto">
<li><strong>${t("route.howTo1Title")}</strong> ${esc(t("route.howTo1Text", { currency: r.currency }))}</li>
<li><strong>${t("route.howTo2Title")}</strong> ${esc(t("route.howTo2Text"))}</li>
<li><strong>${t("route.howTo3Title")}</strong> ${esc(t("route.howTo3Text"))}</li>
<li><strong>${t("route.howTo4Title")}</strong> ${esc(t("route.howTo4Text"))}</li>
</ol>
<h2>${esc(t("route.receiveHeading", { to: frReceiver(r) }))}</h2>
<ul class="payout-list">${payouts}</ul>
<h2>${esc(t("route.tipsHeading"))}</h2>
<ul class="tips"><li>${esc(t("route.tip1"))}</li><li>${esc(t("route.tip2"))}</li><li>${esc(t("route.tip3"))}</li><li>${esc(t("route.tip4"))}</li></ul>
<h2>${esc(t("route.faqHeading", { to: frReceiver(r) }))}</h2>
${faqBlock(faqs)}
${config.whatsappNumber ? `<p class="wa"><a class="btn" href="https://wa.me/${esc(String(config.whatsappNumber).replace(/[^\d]/g, ""))}?text=${encodeURIComponent(`Bonjour SendFair, ${s.currency} vers ${r.name} ${ctx.amount}`)}" target="_blank" rel="noopener">Écrivez-nous sur WhatsApp</a></p>` : ""}
<h2>${esc(t("route.otherRoutes"))}</h2>
<ul class="route-links">${corridors.receivers.filter((x) => FR_RECEIVERS.has(x.id) && x.id !== r.id).map((x) => `<li><a href="${link(prefix, frRouteRel(s, x))}">${esc(frPair(s, x))}</a></li>`).join("")}${corridors.senders.filter((x) => x.id !== s.id).map((x) => `<li><a href="${link(prefix, frRouteRel(x, r))}">${esc(frPair(x, r))}</a></li>`).join("")}</ul>
<p><a class="btn" href="${link(prefix, frHubRel(r))}">${t("route.compareAll")}</a></p>
</div></div></section>`;
  write(rel + "index.html", page({
    prefix, canonical: rel, lang: "fr", og: "home",
    title: frGrammar(top ? t("route.titleBest", { from: frSender(s), to: frReceiver(r), sc: s.currency, rc: r.currency }) : t("route.titleCompare", { from: frSender(s), to: frReceiver(r) })),
    description: t("route.description", { from: frSender(s), to: frReceiver(r), date: dateFr(quotesFile.updatedAt) }),
    jsonld: frLd([faqLd(faqs), crumbs(trail), rankItemList(ctx)]),
    alternates: [{ lang: "en", href: `${site}/${corridorPath(s, r)}` }, { lang: "fr", href: `${site}/${rel}` }, { lang: "x-default", href: `${site}/${corridorPath(s, r)}` }],
    noindex: !top, body
  }));
  if (top) urls.push(rel);
}

function frHubPage(r) {
  const rel = frHubRel(r);
  const prefix = "../".repeat(rel.split("/").filter(Boolean).length);
  const lines = corridors.senders.map((s) => { const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]); return { s, ctx, top: ctx.rows.filter((x) => !x.stale)[0] || null }; });
  const trail = [[config.siteName, ""], [`Envoyer vers ${frReceiver(r)}`, rel]];
  // "Combien coûte un transfert de 1000 euros vers le Maroc ?" (Search Console, Dec 2026): the cost of a
  // euro transfer at common amounts, from today's best service against the mid-market rate.
  const eur = lines.find((l) => l.s.currency === "EUR");
  const eurCost = [];
  if (eur && eur.ctx.mid) {
    const fresh = eur.ctx.rows.filter((x) => !x.stale);
    for (const a of [500, 1000, 2000]) {
      let b = null; for (const x of fresh) { const ev = R.evaluate(x.q, a); if (ev && (!b || ev.gets > b.gets)) b = { gets: ev.gets, p: x.p }; }
      if (!b) continue;
      const lost = a - b.gets / eur.ctx.mid;
      if (!(lost >= 0)) continue;
      eurCost.push([`Combien coûte un transfert de ${moneyFr(a, "EUR", 0)} vers ${frReceiver(r)} ?`, `Aujourd'hui, le service le moins cher que nous avons vérifié, ${b.p.name}, fait arriver ${moneyFr(b.gets, r.currency)} pour ${moneyFr(a, "EUR", 0)}. Au taux du marché, ce serait ${moneyFr(a * eur.ctx.mid, r.currency)}. Le transfert coûte donc environ ${moneyFr(lost, "EUR")} (${(lost / a * 100).toFixed(1).replace(".", ",")} %), frais et marge de change compris.`]);
    }
  }
  const faqs = [
    ...eurCost,
    [t("route.faqCostQ", { to: frReceiver(r) }), t("route.faqCostA", { to: frReceiver(r) })],
    [t("route.faqSafeQ", { to: frReceiver(r) }), t("route.faqSafeA", { to: frReceiver(r) })]
  ];
  const rows = lines.map((l) => `<tr><th scope="row"><a href="${link(prefix, frRouteRel(l.s, r))}">${esc(capFirst(frSender(l.s)))}</a></th><td class="num">${esc(moneyFr(l.ctx.amount, l.s.currency, 0))}</td><td>${l.top ? esc(l.top.p.name) : t("hub.beingChecked")}</td><td class="num top">${l.top ? esc(moneyFr(l.top.gets, r.currency)) : "—"}</td><td><a href="${link(prefix, frRouteRel(l.s, r))}">${t("hub.tableCompare")}</a></td></tr>`).join("");
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(t("hub.heading", { to: frReceiver(r) }))}</h1>
<p class="lede">${esc(t("hub.lede", { to: frReceiver(r) }))}</p>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">${t("hub.tableFrom")}</th><th scope="col" class="num">${t("hub.tablePay")}</th><th scope="col">${t("hub.tableBest")}</th><th scope="col" class="num">${t("hub.tableGets")}</th><th scope="col"></th></tr></thead>
<tbody>${rows}</tbody></table></div>
<h2>${esc(t("hub.receiveHeading", { to: frReceiver(r) }))}</h2>
<ul class="payout-list">${Object.entries(r.payout || {}).map(([k, v]) => `<li><span>${esc(frPayout(k))}</span><span>${esc(frPayoutText(r, k, v))}</span></li>`).join("")}</ul>
<h2>${esc(t("hub.faqHeading"))}</h2>
${faqBlock(faqs)}
<h2>${esc(t("hub.compareRoute"))}</h2>
<ul class="route-links">${corridors.senders.map((s) => `<li><a href="${link(prefix, frRouteRel(s, r))}">${esc(frPair(s, r))}</a></li>`).join("")}</ul>
</div></div></section>`;
  write(rel + "index.html", page({
    prefix, canonical: rel, lang: "fr", og: "home",
    title: t("hub.title", { to: frReceiver(r) }), description: t("hub.lede", { to: frReceiver(r) }),
    jsonld: frLd([faqLd(faqs), crumbs(trail)]),
    alternates: [{ lang: "en", href: `${site}/${hubPath(r)}` }, { lang: "fr", href: `${site}/${rel}` }, { lang: "x-default", href: `${site}/${hubPath(r)}` }],
    body
  }));
  urls.push(rel);
}

function frRatePage(s, r) {
  const rel = frRateRel(s, r);
  const prefix = "../".repeat(rel.split("/").filter(Boolean).length);
  const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
  if (!ctx.mid) return;
  const fresh = ctx.rows.filter((x) => !x.stale);
  const amts = [1, ...(STEP_AMOUNTS[s.currency] || [])];
  const bestAt = (a) => { let b = null; for (const x of fresh) { const ev = R.evaluate(x.q, a); if (ev && (!b || ev.gets > b.gets)) b = { gets: ev.gets, p: x.p }; } return b; };
  const trail = [[config.siteName, ""], [`${s.currency} vers ${r.currency}`, rel]];
  const faqs = [
    [`Quel est le taux ${s.currency} vers ${r.currency} aujourd'hui ?`, `Le taux du marché est 1 ${s.currency} = ${rateFr(ctx.mid)} ${r.currency} (${dateFr(quotesFile.updatedAt)}). Les services de transfert versent un peu moins après leur marge et leurs frais ; le tableau montre ce qui arrive avec le meilleur service vérifié.`],
    [t("rates.midVsHeading"), t("rates.midVsText", { rc: r.currency, to: frReceiver(r) })]
  ];
  const rows = amts.map((a) => { const b = bestAt(a); return `<tr><th scope="row">${esc(moneyFr(a, s.currency, a < 10 ? 2 : 0))}</th><td class="num">${esc(moneyFr(a * ctx.mid, r.currency))}</td><td class="num top">${b ? esc(moneyFr(b.gets, r.currency)) : t("common.noOnlinePrices")}</td><td>${b ? esc(b.p.name) : "—"}</td></tr>`; }).join("");
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(t("rates.heading", { sc: s.currency, rc: r.currency, rate: rateFr(ctx.mid) }))}</h1>
<p class="lede">${esc(t("rates.lede", { sc: s.currency, rc: r.currency, to: frReceiver(r), from: frSender(s), date: dateFr(quotesFile.updatedAt), hasData: "" }))}</p>
<div class="converter" id="sf-conv-fr" data-mid="${ctx.mid}" data-cur="${esc(r.currency)}">
  <label>${esc(t("rates.converterAmount", { sc: s.currency }))} <input type="number" inputmode="decimal" min="0" step="any" value="${config.defaultAmounts[s.currency]}" id="sf-conv-fr-in"></label>
  <div class="conv-out"><span class="k">${esc(t("rates.converterMid"))}</span><span class="v num" id="sf-conv-fr-mid">${esc(moneyFr(config.defaultAmounts[s.currency] * ctx.mid, r.currency))}</span></div>
  <a class="btn" href="${link(prefix, frHubRel(r))}">${esc(t("hub.heading", { to: frReceiver(r) }))}</a>
</div>
<h2>${esc(t("rates.arriveHeading", { to: frReceiver(r) }))}</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">${t("rates.youSend")}</th><th scope="col" class="num">${t("rates.atMid")}</th><th scope="col" class="num">${t("rates.bestGives")}</th><th scope="col">${t("rates.service")}</th></tr></thead>
<tbody>${rows}</tbody></table></div>
<p class="note">${esc(t("rates.tableNote", { from: frSender(s), amount: moneyFr(ctx.amount, s.currency, 0), sc: s.currency }))}</p>
<h2>${esc(t("rates.midVsHeading"))}</h2>
<p>${esc(t("rates.midVsText", { rc: r.currency, to: frReceiver(r) }))}</p>
<h2>${esc(t("rates.faqHeading"))}</h2>
${faqBlock(faqs)}
<h2>${esc(t("rates.sendHeading", { from: frSender(s), to: frReceiver(r) }))}</h2>
<p><a class="btn" href="${link(prefix, frRouteRel(s, r))}">${esc(t("rates.compareAll", { from: frSender(s), to: frReceiver(r) }))}</a></p>
</div></div></section>`;
  const histDays = Object.keys(history.days || {}).sort();
  const rateLd = { "@context": "https://schema.org", "@type": "ExchangeRateSpecification", inLanguage: "fr", currency: r.currency, currentExchangeRate: { "@type": "UnitPriceSpecification", price: +ctx.mid.toPrecision(6), priceCurrency: r.currency, validFrom: midmarket.updatedAt || quotesFile.updatedAt } };
  const dsLd = { "@context": "https://schema.org", "@type": "Dataset", inLanguage: "fr", name: `Historique du taux ${s.currency}/${r.currency}`, variableMeasured: `Taux du marché ${s.currency}/${r.currency}`, temporalCoverage: histDays.length ? `${histDays[0]}/${histDays[histDays.length - 1]}` : String(midmarket.updatedAt || "").slice(0, 10), creator: { "@type": "Organization", name: config.siteName, url: site + "/" }, license: "https://creativecommons.org/licenses/by/4.0/" };
  write(rel + "index.html", page({
    prefix, canonical: rel, lang: "fr", og: "home",
    title: t("rates.title", { sc: s.currency, rc: r.currency, rate: rateFr(ctx.mid) }),
    description: `Taux ${s.currency} vers ${r.currency} aujourd'hui : 1 ${s.currency} = ${rateFr(ctx.mid)} ${r.currency}. Convertisseur, montant reçu avec le meilleur service et historique.`,
    jsonld: frLd([faqLd(faqs), crumbs(trail), rateLd, dsLd]),
    alternates: [{ lang: "en", href: `${site}/${ratePath(s, r)}` }, { lang: "fr", href: `${site}/${rel}` }, { lang: "x-default", href: `${site}/${ratePath(s, r)}` }],
    noindex: !fresh.length, body
  }));
  if (fresh.length) urls.push(rel);
}

function writeFrenchPages() {
  for (const r of corridors.receivers.filter((x) => FR_RECEIVERS.has(x.id))) {
    for (const s of corridors.senders) frRoutePage(s, r, frRouteRel(s, r));
    frHubPage(r);
  }
  for (const { s, r } of ratePairs) {
    if (hasFrRatePage(s, r)) frRatePage(s, r);
  }
}
// ---- Partners: house-calculator sponsors, flights home, eSIMs (data/partners.json) ----
const TRACK_PARTNERS = !!config.trackClicks && !DEMO;
const sponsorHref = (prefix, sp, cid) => TRACK_PARTNERS ? `${prefix}go/${encodeURIComponent(sp.id)}?r=build-${cid}` : sp.url;
const flightHref = (prefix, r, o, d) => TRACK_PARTNERS
  ? `${prefix}go/flights?o=${o}&d=${d}&r=fly-${r.id}`
  : flightTarget(partners, { origin: o, dest: d, receiver: r.id, route: `fly-${r.id}`, now: NOW });
const esimHref = (prefix, r) => TRACK_PARTNERS ? `${prefix}go/esim?r=fly-${r.id}` : esimTarget(partners, { countryName: r.name, route: `fly-${r.id}`, receiver: r.id });
const flightsTracked = !!(partners.travel || {}).flightsWrap;
const esimTracked = !!(partners.travel || {}).esimWrap;
const relFor = (tracked) => tracked ? "sponsored nofollow noopener" : "nofollow noopener";
const extraHref = (prefix, r, x) => TRACK_PARTNERS ? `${prefix}go/${x.id}?r=fly-${r.id}` : extraTarget(partners, x.id, r.id);
const EXTRA_KINDS = [["hotel", "Where to stay"], ["transfer", "Airport pickup"], ["car", "Car hire"], ["esim", "Other travel eSIMs"], ["flights", "Another flight search"], ["claim", "Flight delayed or cancelled?"], ["activity", "Things to do while you're home"]];
function extrasBlock(r, prefix) {
  const xs = extrasFor(partners, r.id);
  if (!xs.length) return "";
  const groups = EXTRA_KINDS.map(([k, label]) => [label, xs.filter((x) => x.kind === k)]).filter(([, l]) => l.length);
  return `<h2>Plan the rest of the trip</h2>
<p>Booked the flight? These cover where to stay, the airport run, a car, data and what to do if the flight goes wrong.</p>
<div class="trip-extras">${groups.map(([label, l]) => `<div class="trip-group"><h3>${esc(label)}</h3>${l.map((x) => `<a class="trip-card" href="${esc(extraHref(prefix, r, x))}" target="_blank" rel="${x.wrap ? "sponsored nofollow noopener" : "nofollow noopener"}"><strong>${esc(x.name)}</strong><span>${esc(x.blurb)}</span></a>`).join("")}</div>`).join("")}</div>`;
}
const hasFlyPage = (r) => ((partners.airports || {})[r.id] || []).length > 0;
const flyPath = (r) => `flying-home/${r.id}/`;

// Paid listing under the house calculator. Labelled, outside the receipt, and only between its dates.
function sponsorBox(cid, prefix, lang) {
  const c = buildCosts.countries[cid];
  if (!c) return "";
  const list = sponsorsFor(partners, cid, NOW).slice(0, 3);
  if (lang === "fr") {
    const nom = t(`names.receivers.${cid}`) || c.name;
    if (!list.length) return `<aside class="sponsor-box empty" aria-label="Publicité"><p><strong>Constructeurs, quincailleries, banques et coopératives :</strong> cet espace est vu par les familles de la diaspora qui chiffrent leur maison avant d'envoyer l'argent. <a href="${link(prefix, "advertise/")}">Annoncer ici</a></p></aside>`;
    return `<aside class="sponsor-box" aria-label="Sponsorisé">
<p class="sponsor-head"><span class="sponsor-tag">Sponsorisé</span> ${esc(capFirst(nom))}</p>
<div class="sponsor-cards">${list.map((sp) => `<a class="sponsor-card" href="${esc(sponsorHref(prefix, sp, cid))}" target="_blank" rel="sponsored noopener"><span class="k">${esc(sp.category)}${sp.badge ? ` · ${esc(sp.badge)}` : ""}</span><strong>${esc(sp.name)}</strong><span class="s">${esc(sp.blurb)}</span>${sp.phone ? `<span class="s">${esc(sp.phone)}</span>` : ""}</a>`).join("")}</div>
<p class="note">Annonces payantes. Elles ne font pas partie du devis et ne changent aucun prix de cette page. Vérifiez l'immatriculation d'un constructeur et demandez des références avant de payer. <a href="${link(prefix, "advertise/")}">Annoncer ici</a></p>
</aside>`;
  }
  if (!list.length) {
    return `<aside class="sponsor-box empty" aria-label="Advertising"><p><strong>Builders, hardware suppliers, SACCOs and banks in ${esc(c.name)}:</strong> this space is seen by families abroad who are pricing a house in ${esc(c.name)} before they send the money. <a href="${link(prefix, "advertise/")}">Advertise here</a></p></aside>`;
  }
  return `<aside class="sponsor-box" aria-label="Sponsored">
<p class="sponsor-head"><span class="sponsor-tag">Sponsored</span> Featured in ${esc(c.name)}</p>
<div class="sponsor-cards">${list.map((sp) => `<a class="sponsor-card" href="${esc(sponsorHref(prefix, sp, cid))}" target="_blank" rel="sponsored noopener"><span class="k">${esc(sp.category)}${sp.badge ? ` · ${esc(sp.badge)}` : ""}</span><strong>${esc(sp.name)}</strong><span class="s">${esc(sp.blurb)}</span>${sp.phone ? `<span class="s">${esc(sp.phone)}</span>` : ""}</a>`).join("")}</div>
<p class="note">Sponsored listings are paid for. They are not part of the receipt and do not change any price on this page. Check a builder's registration and ask for references and receipts before you pay anyone. <a href="${link(prefix, "advertise/")}">Advertise here</a></p>
</aside>`;
}

// Guides for one country (visibility, 24 Dec 2026). Country calculators, country hubs and route pages linked
// to none of the deep guides about that country, so Google and readers met them only through the guides
// index. Articles are matched by their country tag; general building guides fill the list to `min`.
let GUIDE_ARTICLES = null;
function liveGuideArticles() {
  if (GUIDE_ARTICLES) return GUIDE_ARTICLES;
  const day = new Date(NOW).toISOString().slice(0, 10);
  let g = {};
  try { g = read("data/guides.json"); } catch { g = {}; }
  GUIDE_ARTICLES = (g.articles || []).filter((a) => a && a.status !== "draft" && !(a.publishAt && a.publishAt > day));
  return GUIDE_ARTICLES;
}
const BC_IDS = new Set(Object.keys(buildCosts.countries || {}));
const GENERAL_BUILD_GUIDES = ["how-many-bags-of-cement-for-a-house", "check-a-contractor-quote", "fund-a-house-build-from-abroad", "avoid-overpaying-a-contractor", "mason-and-fundi-day-rates", "roofing-sheet-prices"];
function guidesForCountry(cid, pillar, min = 0) {
  const all = liveGuideArticles().filter((a) => !pillar || a.pillar === pillar);
  const own = all.filter((a) => (a.tags || []).includes(cid));
  // Guides written about one country first (the tag list names only it, or the slug names it).
  const score = (x) => (x.slug.includes(cid) ? 0 : (x.tags || []).filter((t) => BC_IDS.has(t)).length === 1 ? 1 : 2);
  own.sort((a, b) => score(a) - score(b) || String(b.updated || "").localeCompare(String(a.updated || "")));
  const out = [...own];
  if (out.length < min && pillar === "build-a-house") {
    for (const slug of GENERAL_BUILD_GUIDES) {
      if (out.length >= min) break;
      const a = all.find((x) => x.slug === slug);
      if (a && !out.includes(a)) out.push(a);
    }
  }
  return out;
}
function guideList(prefix, list, heading) {
  if (!list.length) return "";
  return `<h2>${esc(heading)}</h2><ul class="route-links">${list.map((a) => `<li><a href="${link(prefix, `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul>`;
}

const SENDER_IDS = new Set((corridors.senders || []).map((x) => x.id));
function routeGuideNote(s, r, prefix) {
  // A sending guide written for another sending country (for example Canada) is left off this route.
  const send = guidesForCountry(r.id, "send-money").find((a) => !(a.tags || []).some((t) => SENDER_IDS.has(t) && t !== s.id));
  // The country's main house cost guide comes first when there is one; otherwise the newest building guide.
  const builds = guidesForCountry(r.id, "build-a-house");
  const picks = [send, builds.find((a) => /^cost-to-build-a-house-in-/.test(a.slug)) || builds[0]].filter(Boolean);
  if (!picks.length) return "";
  return `<p class="note"><strong>Guides for ${esc(r.name)}:</strong> ${picks.map((a) => `<a href="${link(prefix, `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a>`).join(" · ")}</p>`;
}
// Short pointer from transfer pages to the flying-home page for that country.
function flyNote(r, prefix) {
  const more = [];
  if (buildCosts.countries[r.id]) more.push(`<a href="${link(prefix, `cost-to-build/${r.id}/`)}">Building in ${esc(r.name)}? Price the house</a>`);
  if (hasFlyPage(r)) more.push(`<a href="${link(prefix, flyPath(r))}">Book a flight to ${esc(r.name)}, plus airport pickup, car hire and an eSIM</a>`);
  more.push(`<a href="${link(prefix, "") + "#alerts"}">Free weekly rate email</a>`);
  return `<p class="fly-note also-note"><strong>Also on SendFair:</strong> ${more.join(" · ")}</p>`;
}

const FLY_TIPS = [
  "If you still need to fly this December, compare dates now: fares for the weeks around Christmas and New Year usually climb as seats sell. For next December, start comparing in September or October and set a price alert on the search page.",
  "Move your dates by a day or two. Midweek departures and returns in the first days of January are often cheaper than the weekend before Christmas; the date grid on the search page shows the difference.",
  "Count the stops, not just the price. A one-stop trip through a Gulf, Istanbul, Addis Ababa, Nairobi or European hub can be much cheaper than a direct flight, but check the layover length and whether the transit country needs a visa for you.",
  "Price the luggage before you book. Families flying home carry gifts, so compare the fare with the bags you will really check in. Extra bags booked online are usually cheaper than paying at the airport.",
  "Check your passport and entry rules on the official government site: many countries want at least six months left on your passport, and some need an e-visa or electronic travel authorisation before you fly."
];
const ARRIVE_TIPS = [
  "A travel eSIM gives you data the moment you land, before you can buy and register a local SIM. Your phone must support eSIM and be unlocked. Local SIM cards usually need registration with your passport at an official shop.",
  "Avoid swapping a big sum at an airport exchange counter. Sending money ahead to your family's mobile money wallet or bank account, at the rate on SendFair, usually leaves more in hand.",
  "If you're visiting a building site, take the itemised house receipt with you and compare it with the bags, blocks and days actually on site."
];

// A real search box: any city to any city, dates and travellers, sent through /go/flights so the
// click is counted and Aviasales opens with live fares. The country pages prefill the destination
// and still list one-tap routes, but the box itself is not limited to countries on the site.
function flightForm(prefix, r, picked = {}, opts = {}) {
  const dflt = tripDates({ now: NOW });
  const today = new Date(NOW).toISOString().slice(0, 10);
  return `<form class="fly-form" action="${prefix}go/flights" method="get" target="_blank">
<input type="hidden" name="r" value="${r ? `fly-${r.id}` : "fly"}">
<label class="fly-field">From<input class="fly-place" name="o" required value="${esc(picked.origin || "")}" placeholder="City or airport" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false"></label>
<label class="fly-field">To<input class="fly-place" name="d" required value="${esc(picked.dest || "")}" placeholder="City or code" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false"></label>
<label>Leaving<input type="date" name="dep" value="${dflt.depart}" min="${today}" required></label>
<label>Coming back<input type="date" name="ret" value="${dflt.ret}" min="${today}"></label>
<label>Adults<select name="pax">${[1, 2, 3, 4, 5, 6].map((n) => `<option${n === 1 ? " selected" : ""}>${n}</option>`).join("")}</select></label>
<button type="submit" class="btn">Search flights</button>
<button type="submit" class="btn btn-alt" name="via" value="kiwi">Also try Kiwi.com</button>
<p class="fly-form-error" role="alert" hidden></p>
${opts.shortNote ? `<p class="fly-form-note">Type a city or a 3-letter airport code. You book and pay on the airline or agent's site.</p>` : ""}${opts.shortNote ? "" : `<p class="fly-form-note">Type a city, or a 3-letter airport code. Any destination works, not only the countries on SendFair. Opens Aviasales (or Kiwi.com) with live fares for your dates; comparing both often finds a cheaper combination. Clear "Coming back" for a one-way ticket. You book and pay on the airline or agent's site.</p>`}
</form>`;
}

// ---------- Content pack 2 (21 Nov 2026) ----------
function waChannel() { return config.whatsappChannelUrl ? `<p class="wa-strip"><a href="${esc(config.whatsappChannelUrl)}" target="_blank" rel="noopener">Get today's best rate on WhatsApp: follow the SendFair channel</a></p>` : ""; }
function waShare(text, url) { return `<a class="wa-share" href="https://wa.me/?text=${encodeURIComponent(text + " " + url)}" target="_blank" rel="noopener">Share on WhatsApp</a>`; }
function walletSlug(w) { return w.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function walletList(r) {
  const wallets = networks(r).filter((w) => !/linked/i.test(w));
  if (!wallets.length) return [];
  const n = corridors.senders.reduce((a, s) => a + mobileRows(s, r).length, 0);
  return n >= 2 ? wallets : [];
}
function walletLinks(r, prefix) {
  const ws = walletList(r);
  return ws.length ? `<p class="fly-note"><strong>Sending to a wallet?</strong> ${ws.map((w) => `<a href="${link(prefix, `send-money-to/${r.id}/${walletSlug(w)}/`)}">${esc(w)}</a>`).join(" · ")}</p>` : "";
}
function mobileRows(s, r) {
  const k = `${s.id}-${r.id}`;
  const list = quotes[k] || [];
  if (!list.length) return [];
  const mid = R.midRate(midmarket, s.currency, r.currency);
  return R.rank({ list, providers, amount: config.defaultAmounts[s.currency], payout: "mobile", mid, now: NOW, staleH, hideH, feed: wiseFeedData.routes[k], feedTiers: (wiseFeedData.tiers || {})[k], country: r.iso2, sharedCurrency: SHARED_CUR.has(r.currency), refAmount: config.defaultAmounts[s.currency] }).filter((x) => !x.stale);
}

// "Send money to M-Pesa / MTN MoMo / OPay ..." : one page per wallet named for a country.
function writeWalletPages() {
  const made = [];
  for (const r of corridors.receivers) {
    const wallets = walletList(r);
    if (!wallets.length) continue;
    const bySender = corridors.senders.map((s) => ({ s, rows: mobileRows(s, r) })).filter((x) => x.rows.length).sort((a, b) => (b.s.id === "uk") - (a.s.id === "uk"));
    if (!bySender.length || bySender.reduce((a, x) => a + x.rows.length, 0) < 2) continue;
    for (const w of wallets) {
      const ws = walletSlug(w);
      const rel = `send-money-to/${r.id}/${ws}/`, prefix = "../../../";
      const others = wallets.filter((x) => x !== w);
      const first = bySender[0], top = first.rows[0];
      const answer = `From ${first.s.short}, ${top.p.name} gives the most to mobile money in ${r.name} today: ${plain(R.money(config.defaultAmounts[first.s.currency], first.s.currency, 0))} arrives as ${plain(R.money(top.gets, r.currency))}.`;
      const blocks = bySender.map(({ s, rows }) => `<h2>From ${esc(s.short)}</h2><div class="table-wrap"><table class="rates-table"><caption>${esc(plain(R.money(config.defaultAmounts[s.currency], s.currency, 0)))} to mobile money in ${esc(r.name)}</caption><thead><tr><th scope="col">Service</th><th scope="col" class="num">Arrives (${esc(r.currency)})</th><th scope="col" class="num">Fee</th></tr></thead><tbody>${rows.slice(0, 5).map((x, i) => `<tr><th scope="row">${i + 1}. ${esc(x.p.name)}</th><td class="num${i === 0 ? " top" : ""}">${esc(plain(R.money(x.gets, r.currency)))}</td><td class="num">${x.ev.fee < 0.005 ? "No fee" : esc(plain(R.money(x.ev.fee, s.currency, 2)))}</td></tr>`).join("")}</tbody></table></div><p><a class="btn btn-ghost" href="${link(prefix, corridorPath(s, r))}">Compare your amount from ${esc(s.short)}</a></p>`).join("\n");
      const faqs = [
        [`What is the cheapest way to send money to ${w} in ${r.name}?`, answer + " The best service changes, so compare on the day you send."],
        [`Do all these services pay into ${w}?`, `They pay out to mobile money wallets in ${r.name}. Wallet choice can vary by service and country, so check that ${w} is offered when you add your recipient.`],
        [`What do I need to send to ${w}?`, `The recipient's full name as registered on the wallet and their ${w} phone number with the country code. A name that doesn't match the wallet can delay or stop the payment.`],
        [`Are there limits on mobile money?`, `Yes. Wallets have daily and balance limits set by the provider and regulator. For a large sum, such as a builder's payment, a bank deposit may be better.`]
      ];
      const trail = [[config.siteName, ""], ["Send money to", "send-money-to/"], [r.name, hubPath(r)], [w, rel]];
      const url = `${site}/${rel}`;
      const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, trail)}
<h1>Send money to ${esc(w)} in ${esc(r.name)}</h1>
<p class="lede"><strong>${esc(answer)}</strong> Ranked by the amount that arrives in the wallet after fees and the exchange-rate margin. Checked ${esc(dateLong)}.</p>
${blocks}
<p>${waShare(`Cheapest way to send money to ${w} today:`, url)}</p>
${waChannel()}
<h2>Before you send</h2>
<ul><li>Use the name exactly as it is registered on the ${esc(w)} account.</li><li>Enter the number with the country code, and double-check it: mobile money payments are hard to reverse.</li><li>For large amounts, check the wallet's limits or choose bank deposit.</li></ul>
${others.length ? `<h2>Other wallets in ${esc(r.name)}</h2><ul class="route-links">${others.map((x) => `<li><a href="${link(prefix, `send-money-to/${r.id}/${walletSlug(x)}/`)}">${esc(x)}</a></li>`).join("")}</ul>` : ""}
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>`;
      // The ranking is per country's mobile-money payout, not per wallet, so only the main wallet
      // (listed first) is indexed; the others are useful pages for visitors but would be near-duplicates.
      const primary = w === wallets[0];
      write(rel + "index.html", page({ prefix, canonical: rel, og: "home", rank: false, noindex: !primary,
        title: fitTitle([`Send money to ${w} in ${r.name}: cheapest today`, `Send money to ${w} ${r.name}: cheapest today`, `Send money to ${w}: best rate today`], 60) + ` | ${config.siteName}`,
        description: `Send money to ${w} in ${r.name}: ${answer}`.slice(0, 158), jsonld: [faqLd(faqs), crumbs(trail)], body }));
      if (primary) urls.push(rel);
      made.push([r, w, rel]);
    }
  }
}

// Buying land safely from abroad. Facts checked 21 Nov 2026 against the sources listed on each page.
const LAND_GUIDES = read("data/land-guides.json");
function writeLandGuides() {
  const hubRel = "guides/buying-land/";
  for (const [id, g] of Object.entries(LAND_GUIDES)) {
    const rel = `${hubRel}${id}/`, prefix = "../../../";
    const r = receiverById[id];
    const faqs = [
      [`How do I check land is genuine in ${g.name}?`, `Do ${g.search} before you pay anything, and have a licensed surveyor check the plot on the ground.`],
      [`Can I buy land in ${g.name} while living abroad?`, `Yes, but use your own lawyer and surveyor, not the seller's, and pay in stages tied to the search, the signed agreement and the registered transfer. A relative can act for you with a written power of attorney.`],
      [`What are the warning signs of land fraud?`, `Pressure to pay quickly, a price far below nearby plots, a seller who avoids an official search, cash payments to agents, and documents you can't verify at ${g.office}.`],
      [`When is the land legally mine?`, `When the transfer is registered and a new official search shows your name. Paying the seller is not enough.`]
    ];
    const trail = [[config.siteName, ""], ["Guides", "guides/"], ["Buying land", hubRel], [g.name, rel]];
    const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, trail)}
<h1>Buying land in ${esc(g.name)} from abroad: how to do it safely</h1>
<p class="lede"><strong>Never pay before ${esc(g.search)}.</strong> Most land fraud against buyers abroad would have been caught by an official search, a surveyor on site and a lawyer who works for you. This is general information, not legal advice: use a qualified lawyer in ${esc(g.name)}. Checked ${esc(new Date(NOW).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }))}.</p>
<h2>Six steps</h2>
<ol class="steps">${g.steps.map(([h, t]) => `<li><strong>${esc(h)}.</strong> ${esc(t)}</li>`).join("")}</ol>
<h2>Paying from abroad</h2>
<p>Pay the lawyer's client account or in stages tied to each step, not a lump sum to an agent. Keep every receipt and the transfer reference. ${r ? `<a href="${link(prefix, hubPath(r))}">Compare what arrives in ${esc(g.name)} today</a> before each payment.` : ""}</p>
<p><a href="${link(prefix, "downloads/building-from-abroad-checklist/")}">Free checklist: building back home from abroad</a></p>
<h2>After the land: the house</h2>
<p><a class="btn" href="${link(prefix, `cost-to-build/${id}/`)}">Price a house in ${esc(g.name)}</a> <a class="btn btn-ghost" href="${link(prefix, "cost-to-build/stage-payments/")}">Plan payments to your builder</a></p>
${waChannel()}
<h2>Questions</h2>
${faqBlock(faqs)}
<h2>Sources</h2>
<ul>${g.sources.map(([n, u]) => `<li><a href="${esc(u)}" rel="nofollow noopener" target="_blank">${esc(n)}</a></li>`).join("")}</ul>
</article></div></section>`;
    write(rel + "index.html", page({ prefix, canonical: rel, og: "home", rank: false,
      title: fitTitle([`Buying land in ${g.name} from abroad: a safe guide`, `Buying land in ${g.name} safely`], 58) + ` · ${config.siteName}`,
      description: `How to buy land in ${g.name} from abroad without being defrauded: official search, surveyor, consents, lawyer and registration, step by step.`,
      jsonld: [faqLd(faqs), crumbs(trail), howToLd(`Buying land in ${g.name} safely`, `Steps to check and register land in ${g.name}.`, g.steps.map(([h, t]) => ({ name: h, text: t })))],
      body }));
    urls.push(rel);
  }
  write(hubRel + "index.html", page({ prefix: "../../", canonical: hubRel, og: "home", rank: false,
    title: `Buying land back home safely: Kenya, Nigeria, Ghana · ${config.siteName}`,
    description: "Step-by-step guides to searching, checking and registering land in Kenya, Nigeria and Ghana when you live abroad, with the official fees and offices.",
    jsonld: [crumbs([[config.siteName, ""], ["Guides", "guides/"], ["Buying land", hubRel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../../", [[config.siteName, ""], ["Guides", "guides/"], ["Buying land", hubRel]])}<h1>Buying land back home safely</h1><p class="lede">An official search, a surveyor on site and your own lawyer stop most land fraud. Pick the country.</p><ul class="route-links big">${Object.entries(LAND_GUIDES).map(([id, g]) => `<li><a href="${link("../../", `${hubRel}${id}/`)}">${esc(g.name)}</a></li>`).join("")}</ul><h2>Five checks before you pay for land from abroad</h2><ol><li><strong>Search the title at the official land registry</strong> yourself or through your lawyer, not through the seller. The search shows the registered owner and any charge, caution or dispute on the plot.</li><li><strong>Send a licensed surveyor to the site</strong> to find the beacons and confirm that the plot on the ground is the plot on the title.</li><li><strong>Hire your own lawyer</strong>, not one introduced by the seller or the agent, to check the documents and draft the sale agreement.</li><li><strong>Pay into a traceable account</strong> in the name on the title or into your lawyer's client account, in stages that follow the paperwork. Avoid cash and payments to a third person.</li><li><strong>Keep every document</strong>: the search, the survey, the agreement, receipts and the transfer forms, until the title is registered in your name.</li></ol><p>Each country guide below gives the official office, the documents and the usual fees, with sources. They are general information, not legal advice.</p></article></div></section>` }));
  urls.push(hubRel);
}

// Seasonal: sending money home for Christmas. Built all year (title carries the year of the next
// Christmas); the homepage and Reels can point to it in Nov-Dec.
function writeChristmasHub() {
  const d = new Date(NOW), y = d.getUTCMonth() === 0 && d.getUTCDate() <= 10 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
  const rel = "send-money-home-for-christmas/", prefix = "../";
  // From 19 December (Nairobi) the send-by date has passed, so the opening line says to send now instead.
  const nbo = new Date(NOW + 3 * 3600e3), lateXmas = nbo.getUTCMonth() === 11 && nbo.getUTCDate() >= 19;
  const rows = (config.priorityRoutes || []).map((k) => { const [a, b] = k.split("-"); const s = senderById[a], r = receiverById[b]; if (!s || !r) return null; const top = routeContext(s, r, prefix, config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale)[0]; return top ? { s, r, top } : null; }).filter(Boolean);
  const faqs = [
    ["When should I send money for Christmas?", lateXmas
      ? `If you are sending now, close to Christmas, send to mobile money, which is usually paid out on holidays too, or for cash pickup where agents are open. A bank deposit sent on 24, 25 or 26 December or around 1 January ${y + 1} may wait until the next working day. Check the arrival time the service shows before you pay.`
      : `Send by about 18 to 19 December ${y}. Banks and agents slow down around 25 and 26 December and 1 January, and some countries have other public holidays in December, such as Jamhuri Day (12 December) in Kenya.`],
    ["Is it cheaper to send early?", "Not always: the rate moves daily. Set a free rate alert and send when the rate suits you, a few days before the money is needed."],
    ["What's the fastest way for money to arrive?", "Mobile money is usually the fastest payout. Bank deposits can take longer around holidays."]
  ];
  const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["Christmas", rel]])}
<h1>Sending money home for Christmas ${y}</h1>
<p class="lede">${lateXmas ? "<strong>Sending late?</strong> Banks and agents slow down on 25 and 26 December, so send as soon as you can, by mobile money or cash pickup where you can. Compare first" : "<strong>Send by about 18 to 19 December</strong> so the money arrives before the holidays, and compare first"}: on the busiest routes the best service gives noticeably more than the worst. Rates checked ${esc(dateLong)}.</p>
<div class="table-wrap"><table class="rates-table"><caption>Best service today on the busiest routes</caption><thead><tr><th scope="col">Route</th><th scope="col">Best today</th><th scope="col" class="num">You pay in total</th><th scope="col" class="num">Arrives</th></tr></thead><tbody>${rows.map(({ s, r, top }) => `<tr><th scope="row"><a href="${link(prefix, corridorPath(s, r))}">${esc(capFirst(s.short))} to ${esc(r.name)}</a></th><td>${esc(top.p.name)}</td><td class="num">${esc(plain(R.money(config.defaultAmounts[s.currency], s.currency, 0)))}</td><td class="num top">${esc(plain(R.money(top.gets, r.currency)))}</td></tr>`).join("")}</tbody></table></div>
<p><a class="btn" href="${link(prefix, "send-money-to/")}">Compare your own route</a> <a class="btn btn-ghost" href="${link(prefix, "")}#alerts">Free rate alert</a></p>
${waChannel()}
<h2>Booking a flight for Christmas?</h2>
<p>Search any city with your dates, then book the airport pickup and a travel eSIM before you go.</p>
<ul class="route-links">${corridors.receivers.filter(hasFlyPage).slice(0, 12).map((r) => `<li><a href="${link(prefix, flyPath(r))}">Flights home to ${esc(r.name)}</a></li>`).join("")}</ul>
<h2>Your December checklist</h2>
<ol>
<li>Compare on the day, by what arrives, not by the fee.</li>
<li>Send a few days before you need it; allow extra time for bank deposits.</li>
<li>Check the recipient's name and number: mobile money payments are hard to reverse.</li>
<li>Need a flight? <a href="${link(prefix, "flying-home/")}">Book a flight to any city</a>, then sort airport pickup, car hire and an eSIM.</li>
<li>Building over the holidays? <a href="${link(prefix, "cost-to-build/stage-payments/")}">Plan the builder's payments</a> before you travel.</li>
</ol>
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home", rank: false,
    title: `Sending money home for Christmas ${y}: best services · ${config.siteName}`,
    description: `When to send money home for Christmas ${y}, the cut-off times to watch, and which service gives the most today on the busiest routes to Africa.`,
    jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Christmas", rel]])], body }));
  urls.push(rel);
}

// Paying school fees from abroad: what the best service charges to land a fee amount.
const SCHOOL_FEES = read("data/school-fees.json");
function writeSchoolFees() {
  const hub = "school-fees/";
  const made = [];
  for (const [id, amts] of Object.entries(SCHOOL_FEES)) {
    const r = receiverById[id];
    if (!r) continue;
    const rel = `${hub}${id}/`, prefix = "../../";
    const lines = corridors.senders.map((s) => { const top = routeContext(s, r, prefix, config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale)[0]; return top ? { s, top } : null; }).filter(Boolean).slice(0, 4);
    if (!lines.length) continue;
    const need = (top, amt) => amt / top.ev.rate + (top.ev.fee || 0);
    const faqs = [
      [`How do I pay school fees in ${r.name} from abroad?`, `Send to the school's bank account or official mobile-money business number, with the student's name and admission number as the reference, then send the receipt to the school. Don't pay into a personal account.`],
      [`How much do I need to send to cover the fee?`, `Take the exact fee from the school's invoice. The table shows roughly what to send for a few round example amounts with the service giving the most today, including its fee; scale it to your figure and add a little in case the rate moves.`],
      [`When should I send?`, `A week before the fee deadline, so a bank transfer has time to clear. Set a rate alert a few weeks ahead.`]
    ];
    const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["School fees", hub], [r.name, rel]])}
<h1>Paying school fees in ${esc(r.name)} from abroad</h1>
<p class="lede"><strong>Pay the school directly, to its bank account or official business number, with the student's admission number as the reference.</strong> The table shows about what to send for a few example amounts with the service giving the most today. The amounts are round examples, not fees we have checked for any school: use the figure on your school's invoice. Rates checked ${esc(dateLong)}.</p>
<div class="table-wrap"><table class="rates-table"><caption>About what to send (best service today, fee included)</caption><thead><tr><th scope="col">Example amount</th>${lines.map(({ s }) => `<th scope="col" class="num">From ${esc(s.short)}</th>`).join("")}</tr></thead><tbody>${amts.map((a) => `<tr><th scope="row">${esc(plain(R.money(a, r.currency, 0)))}</th>${lines.map(({ s, top }) => `<td class="num">${esc(plain(R.money(need(top, a), s.currency, 0)))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<p class="note">Best service today: ${lines.map(({ s, top }) => `${esc(top.p.name)} from ${esc(s.short)}`).join("; ")}. Rates move; compare on the day you pay.</p>
<p>${lines.map(({ s }) => `<a class="btn btn-ghost" href="${link(prefix, corridorPath(s, r))}">Compare from ${esc(s.short)}</a>`).join(" ")}</p>
${waChannel()}
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>`;
    write(rel + "index.html", page({ prefix, canonical: rel, og: "home", rank: false,
      title: fitTitle([`Paying school fees in ${r.name} from abroad`, `School fees ${r.name}: paying from abroad`], 58) + ` · ${config.siteName}`,
      description: `How to pay school fees in ${r.name} from the UK, the US or Canada, and about how much to send to cover the fee with the best service today.`,
      jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["School fees", hub], [r.name, rel]])], body }));
    urls.push(rel);
    made.push(r);
  }
  if (made.length) {
    write(hub + "index.html", page({ prefix: "../", canonical: hub, og: "home", rank: false,
      title: `Paying school fees in Africa from abroad · ${config.siteName}`,
      description: "How to pay school fees from abroad without the school receiving less than the invoice: how much to send, the reference to use and the best service today.",
      jsonld: [crumbs([[config.siteName, ""], ["School fees", hub]])],
      body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../", [[config.siteName, ""], ["School fees", hub]])}<h1>Paying school fees from abroad</h1><p class="lede">Each country page works out how much to send so the school receives the full fee, using today's best-value service for that route.</p><h2>Tips before you pay</h2><ul><li><strong>Ask the school for an official invoice</strong> with its bank account name and number, and pay that account directly rather than a person.</li><li><strong>Check who pays the receiving charges.</strong> Some banks take a fee on incoming transfers, so the school may receive less than you sent. Ask the school or the bank how much to add.</li><li><strong>Put the pupil's name and admission number in the payment reference</strong>, and keep the transfer receipt until the school confirms payment.</li><li><strong>Send a few days early.</strong> Payments around the start of term are busy, and a bank transfer can take one to three working days.</li><li><strong>Compare the amount that arrives, not only the fee.</strong> The exchange rate usually costs more than the fee.</li></ul><h2>Pick the country</h2><ul class="route-links big">${made.map((r) => `<li><a href="${link("../", `${hub}${r.id}/`)}">${esc(r.name)}</a></li>`).join("")}</ul></article></div></section>` }));
    urls.push(hub);
  }
}

// Outreach: a page for diaspora associations, churches and blogs to add the free rate box.
function writeCommunities() {
  const rel = "for-communities/", prefix = "../";
  const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["For communities", rel]])}
<h1>Free tools for diaspora associations, churches and blogs</h1>
<p class="lede">Help your members send more home. Add SendFair's free rate box to your website, newsletter or WhatsApp group. No cost, no sign-up, and we never pay for or sell rankings.</p>
<h2>What you can use</h2>
<ul>
<li><strong>The rate box</strong> for your website: today's best service for your route. <a href="${link(prefix, "embed/")}">Get the code</a>.</li>
<li><strong>The WhatsApp channel</strong> for your group: one message a day with the best rates. ${config.whatsappChannelUrl ? `<a href="${esc(config.whatsappChannelUrl)}" target="_blank" rel="noopener">Follow it</a>.` : ""}</li>
<li><strong>House cost calculator and builder payment planner</strong> for members building back home: <a href="${link(prefix, "cost-to-build/")}">cost to build</a>, <a href="${link(prefix, "cost-to-build/stage-payments/")}">stage payments</a>.</li>
<li><strong>Land guides</strong>: <a href="${link(prefix, "guides/buying-land/")}">buying land back home safely</a>.</li>
<li><strong>Monthly data</strong>: the <a href="${link(prefix, "reports/")}">SendFair Remittance Cost Index</a>, free to quote with credit.</li>
</ul>
<h2>Talk to us</h2>
<p>Want a talk for your members, a co-branded page, or data for an article? Email <a href="mailto:${esc(config.contactEmail || "hello@sendfair.africa")}">${esc(config.contactEmail || "hello@sendfair.africa")}</a>.</p>
</article></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home", rank: false,
    title: `Free tools for diaspora communities · ${config.siteName}`,
    description: "Add SendFair's free rate box, WhatsApp channel and house tools to your association, church or blog. No cost, no paid rankings.",
    jsonld: [crumbs([[config.siteName, ""], ["For communities", rel]])], body }));
  urls.push(rel);
}

// Ready-to-paste WhatsApp summary for the channel and groups (admin only, behind Cloudflare Access).
function writeWhatsappWeekly() {
  const days = Object.keys(history.days || {}).sort().slice(-7);
  const lines = [];
  for (const key of config.priorityRoutes || []) {
    const [a, b] = key.split("-"); const s = senderById[a], r = receiverById[b];
    if (!s || !r) continue;
    const top = routeContext(s, r, "", config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale)[0];
    if (!top) continue;
    const wins = {};
    for (const d of days) for (const id of ((history.days[d] || {})[key] || {}).by || []) wins[id] = (wins[id] || 0) + 1;
    const best = Object.entries(wins).sort((x, y) => y[1] - x[1])[0];
    lines.push(`• ${capFirst(s.short)} → ${r.name}: today ${top.p.name}, ${plain(R.money(config.defaultAmounts[s.currency], s.currency, 0))} = ${plain(R.money(top.gets, r.currency))}${best ? `; this week ${(providers[best[0]] || { name: best[0] }).name} led on ${best[1]} of ${days.length} days` : ""}`);
  }
  const text = `💸 SendFair weekly rate check (${dateLong})\n\nWho gives the most this week:\n${lines.join("\n")}\n\nCompare your own amount: ${site}\nBooking a flight? Search any city, then pickup and eSIMs: ${site}/flying-home/\nBuilding back home? ${site}/cost-to-build/\nFollow us everywhere: ${site.replace("https://", "")}/follow`;
  write("admin/whatsapp/index.html", page({ prefix: "../../", canonical: "admin/whatsapp/", noindex: true, rank: false, title: `WhatsApp weekly summary · ${config.siteName}`, description: "Ready-to-paste weekly summary.",
    body: `<section class="block page"><div class="wrap"><div class="prose wide"><h1>WhatsApp weekly summary</h1><p>Rebuilt with every rate update. Tap Copy, then paste into the SendFair channel and your groups.</p><textarea id="wa-text" rows="16" style="width:100%;font:inherit;padding:12px;border-radius:12px">${esc(text)}</textarea><p><button class="btn" type="button" onclick="var t=document.getElementById('wa-text');t.select();navigator.clipboard&&navigator.clipboard.writeText(t.value);this.textContent='Copied'">Copy</button> <a class="btn btn-ghost" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Open in WhatsApp</a></p></div></div></section>` }));
}

// "London to Nairobi flight prices by month": only for routes with at least 4 priced months.
const citySlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function farePagesFor(rid) {
  return Object.values(fares.pairs || {}).filter((p) => p.receiver === rid && (p.months || []).length >= 4).map((p) => {
    const oName = (Object.values(partners.origins || {}).flat().find(([c]) => c === p.origin) || [p.origin, p.origin])[1];
    const dName = ((partners.airports || {})[rid] || []).find(([c]) => c === p.dest) || [p.dest, p.dest];
    return { ...p, oName, dName: dName[1], rel: `flying-home/${rid}/${citySlug(oName)}-to-${citySlug(dName[1])}-flight-prices/` };
  });
}
function writeFarePages() {
  for (const r of corridors.receivers) {
    if (!hasFlyPage(r)) continue;
    for (const f of farePagesFor(r.id)) {
      const prefix = "../../../";
      const ms = f.months;
      const min = ms.reduce((a, b) => (b.price < a.price ? b : a));
      const max = Math.max(...ms.map((m) => m.price));
      const mName = (m) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
      const dec = ms.find((m) => m.month.endsWith("-12"));
      const money = (n) => plain(R.money(n, f.currency, 0));
      const answer = `The cheapest month found to fly ${f.oName} to ${f.dName} is ${mName(min.month)}, from about ${money(min.price)} return.${dec ? ` December starts from about ${money(dec.price)}.` : ""}`;
      const faqs = [
        [`When is the cheapest time to fly from ${f.oName} to ${f.dName}?`, answer + " These are the lowest fares travellers found recently; book early for December."],
        [`Are these live prices?`, `No. They are the lowest return fares travellers found on Aviasales in the last few days, by month of departure. Search with your dates for live prices.`],
        [`How do I get the price shown?`, `Search with flexible dates in that month. Prices change daily and seats at the lowest fare sell out first.`]
      ];
      const trail = [[config.siteName, ""], ["Book a flight", "flying-home/"], [r.name, flyPath(r)], [`${f.oName} to ${f.dName}`, f.rel]];
      const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(f.oName)} to ${esc(f.dName)} flight prices by month</h1>
<p class="lede"><strong>${esc(answer)}</strong> Lowest return fares travellers found in the last few days, updated weekly (${esc(new Date(fares.updatedAt || NOW).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))}). Live fares differ.</p>
<div class="table-wrap"><table class="rates-table fare-table"><caption>Lowest return fare found, by month of departure (${esc(f.currency)})</caption><thead><tr><th scope="col">Month</th><th scope="col" class="num">From</th><th scope="col">Compared with the dearest month</th></tr></thead><tbody>${ms.map((m) => `<tr${m === min ? ' class="top"' : ""}><th scope="row">${esc(mName(m.month))}</th><td class="num">${esc(money(m.price))}</td><td><span class="fare-bar" style="width:${Math.max(6, Math.round(m.price / max * 100))}%"></span></td></tr>`).join("")}</tbody></table></div>
<h2>Search your dates</h2>
${flightForm(prefix, r, { origin: `${f.oName} (${f.origin})`, dest: `${f.dName} (${f.dest})` })}
<p><a href="${link(prefix, flyPath(r))}">Airport pickup, car hire and eSIMs for ${esc(r.name)}</a> · <a href="${link(prefix, hubPath(r))}">Send money to ${esc(r.name)} ahead of your trip</a></p>
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>`;
      write(f.rel + "index.html", page({ prefix, canonical: f.rel, og: "home", rank: false,
        title: fitTitle([`${f.oName} to ${f.dName} flight prices by month`, `${f.oName}–${f.dName} flights: cheapest month`], 58) + ` · ${config.siteName}`,
        description: answer.slice(0, 158), jsonld: [faqLd(faqs), crumbs(trail)], body }));
      urls.push(f.rel);
    }
  }
}

// Free download: "Building back home from abroad" checklist, offered for an email (Buttondown tag
// "checklist"). The printable page itself is noindex; the offer page is indexed.
const CHECKLIST = read("data/checklist.json");
// "What did your build cost?" survey (22 Nov 2026): answers go to /api/build-survey (KV), listed at
// /admin/build-survey. Used to check the estimates against real builds; nothing personal is required.
function writeBuildSurvey() {
  const rel = "cost-to-build/survey/", prefix = "../../";
  const ids = Object.keys(buildCosts.countries || {});
  const name = (id) => (corridors.receivers.find((r) => r.id === id) || {}).name || (buildCosts.countries[id] || {}).name || id;
  const cur = (id) => (buildCosts.countries[id] || {}).currency || "";
  const opts = ids.sort((a, b) => name(a).localeCompare(name(b))).map((id) => `<option value="${esc(id)}" data-cur="${esc(cur(id))}">${esc(name(id))}</option>`).join("");
  const year = new Date().getUTCFullYear();
  write(rel + "index.html", page({ prefix, canonical: rel, rank: false, og: "home",
    title: `What did your build cost? A 2-minute survey · ${config.siteName}`,
    description: "Built or building a house back home? Tell us what it really cost. Answers are anonymous and help everyone check their own quotes.",
    jsonld: [crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Build cost survey", rel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Build cost survey", rel]])}
<h1>What did your build cost?</h1>
<p class="lede">If you've built, or are building, a house back home, tell us what it really cost. It takes 2 minutes. Your answers are anonymous and help other people check their quotes against real builds, not just price lists.</p>
<form id="bs-form" class="sp-form survey-form" novalidate>
<label class="label" for="bs-country">Country you built in</label><select id="bs-country" name="country" required><option value="">Choose…</option>${opts}</select>
<label class="label" for="bs-town">Town or county (optional)</label><input id="bs-town" name="town" maxlength="60" placeholder="e.g. Kiambu">
<fieldset><legend class="label">How far is the build?</legend>
<label><input type="radio" name="stage" value="planning"> Still planning (quotes only)</label>
<label><input type="radio" name="stage" value="building"> Building now</label>
<label><input type="radio" name="stage" value="finished"> Finished</label></fieldset>
<label class="label" for="bs-amount">Total spent (or quoted) so far</label>
<div class="row2"><input id="bs-amount" name="amount" inputmode="numeric" required placeholder="e.g. 4,500,000"><select id="bs-cur" name="currency" aria-label="Currency"><option>GBP</option><option>USD</option><option>EUR</option><option>CAD</option></select></div>
<fieldset><legend class="label">What does that total include?</legend>
${[["land", "Land"], ["materials", "Materials"], ["labour", "Labour"], ["finishes", "Finishes (tiles, kitchen, paint)"], ["fees", "Fees (architect, approvals)"]].map(([v, l]) => `<label><input type="checkbox" name="includes" value="${v}"> ${l}</label>`).join("")}</fieldset>
<div class="row2"><div><label class="label" for="bs-bed">Bedrooms</label><input id="bs-bed" name="bedrooms" type="number" min="1" max="12" placeholder="3"></div>
<div><label class="label" for="bs-size">Floor size in m² (if you know it)</label><input id="bs-size" name="size" type="number" min="10" max="4999" placeholder="110"></div></div>
<label class="label" for="bs-year">Year finished (or expected)</label><input id="bs-year" name="year" type="number" min="2000" max="2035" placeholder="${year}">
<label class="label" for="bs-surprise">What cost more than you expected? (optional)</label><textarea id="bs-surprise" name="surprise" maxlength="300" rows="3"></textarea>
<label class="label" for="bs-email">Email, only if you'd like the results (optional)</label><input id="bs-email" name="email" type="email" autocomplete="email">
<input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<p><button class="btn" type="submit">Send my answers</button></p>
<p id="bs-msg" role="status"></p>
</form>
<p class="note">We only publish totals and averages, never single answers. No names are asked. An email, if you give one, is used only to send you the results.</p>
<p>While you're here: <a href="${link(prefix, "cost-to-build/")}">house cost calculator</a> · <a href="${link(prefix, "downloads/building-from-abroad-checklist/")}">free building checklist</a></p>
</article></div></section>
<script>(function(){var f=document.getElementById("bs-form"),m=document.getElementById("bs-msg"),c=document.getElementById("bs-country"),cu=document.getElementById("bs-cur");
c.addEventListener("change",function(){var o=c.options[c.selectedIndex],k=o&&o.getAttribute("data-cur");if(!k)return;for(var i=cu.options.length-1;i>=0;i--)if(cu.options[i].dataset.local)cu.remove(i);var n=document.createElement("option");n.textContent=k;n.dataset.local="1";cu.insertBefore(n,cu.firstChild);cu.value=k;});
f.addEventListener("submit",function(e){e.preventDefault();var d=new FormData(f),b={};d.forEach(function(v,k){if(k==="includes"){(b.includes=b.includes||[]).push(v)}else b[k]=v});m.textContent="Sending…";
fetch("/api/build-survey",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json()}).then(function(j){if(j.ok){f.reset();m.textContent="Thank you! Your answers are in.";if(window.sfEvent)sfEvent("build_survey",{country:b.country})}else m.textContent=j.error||"Something went wrong. Please try again."}).catch(function(){m.textContent="Couldn't send. Check your connection and try again."})});})();</script>` }));
  urls.push(rel);
}

function writeChecklist() {
  const rel = "downloads/building-from-abroad-checklist/", prefix = "../../";
  const nl = config.newsletterFormAction || "";
  const listHtml = CHECKLIST.map(([h, items]) => `<h2>${esc(h)}</h2><ul class="check-list">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`).join("\n");
  // Printable checklist (noindex)
  write(rel + "print/index.html", page({ prefix: "../../../", canonical: rel + "print/", noindex: true, rank: false, og: "home",
    title: `Building back home from abroad: the checklist · ${config.siteName}`, description: "Printable checklist.",
    body: `<section class="block page"><div class="wrap"><article class="prose wide checklist-print"><h1>Building back home from abroad: the checklist</h1><p class="lede">From buying land to the handover. Tick each box before you pay for the next stage. From ${esc(config.siteName)} (sendfair.africa), free to share.</p>${listHtml}<p><button class="btn" type="button" onclick="window.print()">Print or save as PDF</button></p><p class="note">General guidance, not legal or engineering advice. Use a qualified lawyer, surveyor and engineer in the country where you build.</p></article></div></section>` }));
  const form = nl ? `<form class="qc-wait lead-form" id="cl-form" action="${esc(nl)}" method="post" target="_blank">${nl.includes("embed-subscribe") ? `<input type="hidden" name="embed" value="1">` : ""}<input type="hidden" name="tag" value="checklist"><label class="label" for="cl-email">Email</label><input id="cl-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com"><button type="submit" class="btn">Send me the checklist</button></form>
<p id="cl-done" hidden><a class="btn" href="${link(prefix, rel + "print/")}">Open the checklist</a> Check your inbox to confirm your email for occasional building-cost updates.</p>
<script>(function(){var f=document.getElementById("cl-form"),d=document.getElementById("cl-done");if(f&&d)f.addEventListener("submit",function(){setTimeout(function(){d.hidden=false;f.hidden=true},300)});})();</script>` : `<p><a class="btn" href="${link(prefix, rel + "print/")}">Open the checklist</a></p>`;
  write(rel + "index.html", page({ prefix, canonical: rel, rank: false, og: "home",
    title: `Free checklist: building a house back home from abroad · ${config.siteName}`,
    description: "A free, printable checklist for building a house in Africa while living abroad: land, drawings, permits, quotes, stage payments, site checks and handover.",
    jsonld: [crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Free checklist", rel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Free checklist", rel]])}
<h1>Building back home from abroad: the free checklist</h1>
<p class="lede">${CHECKLIST.reduce((a, [, i]) => a + i.length, 0)} checks in 5 stages, from buying land to the handover, so you never pay for work you haven't seen. Printable, one page per stage.</p>
<ul>${CHECKLIST.map(([h, items]) => `<li><strong>${esc(h)}</strong>: ${items.length} checks</li>`).join("")}</ul>
${form}
<p>Also free: <a href="${link(prefix, "cost-to-build/")}">house cost calculator</a> · <a href="${link(prefix, "cost-to-build/stage-payments/")}">stage payment planner</a> · <a href="${link(prefix, "guides/buying-land/")}">buying land safely</a></p>
</article></div></section>` }));
  urls.push(rel);
}

function writeFlyingHome() {
  const rs = corridors.receivers.filter(hasFlyPage);
  const senders = corridors.senders.filter((s) => ((partners.origins || {})[s.id] || []).length);
  const travelDisclosure = (flightsTracked || esimTracked)
    ? `Some flight, hotel, eSIM, airport pickup, car hire, claim and activity links are affiliate links: if you book, we may earn a commission at no extra cost to you. It never changes the advice on this page.`
    : `Flight and eSIM links open the search sites directly. SendFair earns nothing from them.`;
  for (const r of rs) {
    const rel = flyPath(r), prefix = "../../";
    const ports = partners.airports[r.id];
    const nets = networks(r);
    const portNames = joinList(ports.map(([code, name]) => `${name} (${code})`));
    const trail = [[config.siteName, ""], ["Book a flight", "flying-home/"], [r.name, rel]];
    const faqs = [
      [`Which airports do people fly into in ${r.name}?`, `The main international airports are ${ports.map(([code, name]) => `${name} (${code})`).join(" and ")}. The search box also accepts any other city, or use the quick links from the UK, the US, Canada, Europe and Australia.`],
      [`When should I book flights home to ${r.name} for December?`, `If you still need to fly this December, compare dates now. For next December, start comparing in September or October. Fares for the weeks around Christmas and New Year usually rise as seats sell, and moving your dates by a day or two can make a large difference.`],
      [`How do I get mobile data when I land in ${r.name}?`, `A travel eSIM works as soon as you land if your phone supports eSIM and is unlocked. A local SIM is usually cheaper for a long stay but needs registration with your passport at an official shop.`],
      [`What's the cheapest way to have money ready when I arrive in ${r.name}?`, `Send it ahead to a family member's ${nets.length ? `mobile money wallet (${joinList(nets)}) or ` : ""}bank account using the best rate on SendFair, rather than exchanging cash at the airport.`]
    ];
    const fromBlocks = senders.map((s) => {
      const origins = partners.origins[s.id];
      return `<h3>From ${esc(s.short)}</h3><ul class="route-links fly-links">${origins.flatMap(([o, oName]) => ports.map(([d, dName]) => `<li><a href="${esc(flightHref(prefix, r, o, d))}" target="_blank" rel="${relFor(flightsTracked)}">${esc(oName)} to ${esc(dName)}</a></li>`)).join("")}</ul>`;
    }).join("\n");
    const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>Book a flight to ${esc(r.name)}</h1>
<p class="lede">Search a flight into ${esc(portNames)}, or change the cities and fly anywhere. Then book the airport pickup or a car, get mobile data for when you land, and send the money you'll need ahead of you at a fair rate. Planning for December? Read the booking tips first.</p>
<h2>Search flights</h2>
${flightForm(prefix, r, { dest: `${ports[0][1]} (${ports[0][0]})` })}
<p>Or open a quick search from your nearest city (leaving in 3 weeks, back 2 weeks later; you can change the dates on the next page).</p>
${fromBlocks}
${farePagesFor(r.id).length ? `<h2>Cheapest month to fly</h2><ul class="route-links">${farePagesFor(r.id).map((f) => `<li><a href="${link(prefix, f.rel)}">${esc(f.oName)} to ${esc(f.dName)}: prices by month</a></li>`).join("")}</ul>` : ""}
<h2>Booking tips for the December rush</h2>
<ul class="tips">${FLY_TIPS.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h2>When you land</h2>
<ul class="tips">${ARRIVE_TIPS.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<p><a class="btn" href="${esc(esimHref(prefix, r))}" target="_blank" rel="${relFor(esimTracked)}">Get a travel eSIM for ${esc(r.name)}</a></p>
${extrasBlock(r, prefix)}
<h2>Send money ahead to ${esc(r.name)}</h2>
<p>Compare what arrives${nets.length ? ` by ${esc(joinList(nets))}, bank or cash pickup` : ""} before you travel:</p>
<ul class="route-links">${corridors.senders.filter((s) => s.region !== "gulf").map((s) => `<li><a href="${link(prefix, corridorPath(s, r))}">${esc(s.label)} to ${esc(r.name)}</a></li>`).join("")}</ul>
${buildCosts.countries[r.id] ? `<p>Visiting a building site? <a href="${link(prefix, `cost-to-build/${r.id}/`)}">Open the ${esc(r.name)} house calculator</a> and take the itemised receipt with you.</p>` : ""}
<p class="note">${esc(travelDisclosure)} Fares and availability are set by the airlines and booking sites; check the final price before you pay.</p>
<h2>Questions</h2>
${faqBlock(faqs)}
<h2>Book a flight to another country</h2>
<ul class="route-links">${rs.filter((x) => x.id !== r.id).map((x) => `<li><a href="${link(prefix, flyPath(x))}">${esc(x.name)}</a></li>`).join("")}</ul>
</div></div></section>`;
    write(rel + "index.html", page({ prefix, canonical: rel, rank: false, og: "home",
      title: fitTitle([`Book a flight to ${r.name}: fares, eSIM and money`, `Book a flight to ${r.name}`], 49) + ` · ${config.siteName}`,
      description: fitDescription([`Search flights to ${portNames}, or any other city. Booking tips, a travel eSIM and the cheapest way to have money ready when you land.`, `Search flights to ${portNames}, or any other city. Booking tips, a travel eSIM and money ready for when you land.`, `Search flights to ${portNames}, or any other city.`]),
      jsonld: [faqLd(faqs), crumbs(trail)], body }));
    urls.push(rel);
  }
  const trail = [[config.siteName, ""], ["Book a flight", "flying-home/"]];
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav("../", trail)}
<h1>Book a flight</h1>
<p class="lede">Search flights between any cities, then book and pay on Aviasales or Kiwi.com. SendFair does not sell the ticket.</p>
<h2>Search any route</h2>
${flightForm("../", null)}
${rs.length ? `<h2>Countries we cover</h2>
<ul class="route-links big">${rs.map((r) => `<li><a href="${link("../", flyPath(r))}">${esc(r.name)}</a></li>`).join("")}</ul>` : ""}
<h2>Booking tips for the December rush</h2>
<ul class="tips">${FLY_TIPS.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<p class="note">${esc(travelDisclosure)}</p>
</div></div></section>`;
  write("flying-home/index.html", page({ prefix: "../", canonical: "flying-home/", rank: false, og: "home",
    title: `Book a flight to any city: fares, eSIM and money · ${config.siteName}`,
    description: `Search flights between any cities and book on Aviasales or Kiwi.com. Country guides add airport pickup, car hire, a travel eSIM and money tips.`,
    jsonld: [crumbs(trail)], body }));
  urls.push("flying-home/");
}

function writeAdvertisePage() {
  const countries = Object.values(buildCosts.countries).map((c) => c.name);
  const trail = [[config.siteName, ""], ["Advertise", "advertise/"]];
  const body = `<section class="block page"><div class="wrap"><article class="prose">
${crumbNav("../", trail)}
<h1>Advertise on SendFair</h1>
<p class="lede">SendFair is used by Africans living in the UK, the US, Canada, Europe and Australia to compare money transfers home and to price a house before they send the money for it. If you build, supply materials, lend or sell property in ${esc(joinList(countries.slice(0, 3)))} or another of the ${countries.length} countries we cover, this is the moment they are deciding who to trust.</p>
<h2>Featured listing on the house calculator</h2>
<p>Your business appears under the house calculator for the country you choose: the country page, the 2-, 3- and 4-bedroom pages and the city pages. Up to three listings per country, so yours is never lost in a crowd. Each listing has your name, what you do, a short description, a phone number if you like, and a link to your site or WhatsApp.</p>
<p>It suits contractors and builders, hardware and materials suppliers, quantity surveyors and architects, SACCOs and banks with diaspora mortgages or building loans, land and title-search services, and real-estate developers.</p>
<h2>The rules</h2>
<ul class="tips">
<li>Every listing is labelled <strong>Sponsored</strong> and sits outside the receipt. Paying never changes a price, a quantity or the total.</li>
<li>Listings never appear inside the money-transfer rankings, which are sorted only by how much arrives.</li>
<li>We check that your business is registered${countries.includes("Kenya") ? " (for contractors in Kenya, your NCA registration)" : ""} and may decline a listing that our readers could be harmed by.</li>
<li>You get a monthly report of the clicks your listing received.</li>
</ul>
<h2>Founding sponsors</h2>
<p>We are taking our first sponsors now, at founding rates that stay fixed for as long as you renew. Email <span class="email">${esc(config.contactEmail)}</span> with your business name, registration number, the country and towns you serve, a description of up to 30 words, and the link you want people to open. We reply with the rate and a start date.</p>
<p class="note">See <a href="${link("../", "disclosure/")}">how we make money</a> for how sponsorship, referrals and advertising are kept apart from the rankings.</p>
</article></div></section>`;
  write("advertise/index.html", page({ prefix: "../", canonical: "advertise/", rank: false,
    title: `Advertise on SendFair: reach the diaspora building home`,
    description: `Featured listings for builders, suppliers, SACCOs and banks on SendFair's house calculator, seen by Africans abroad pricing a house in ${countries.length} countries.`,
    jsonld: [crumbs(trail)], body }));
  urls.push("advertise/");
}

// One shareable link for every SendFair social account: /follow/.
function qrSvg(text) {
  let QR;
  try { QR = createRequire(import.meta.url)("qrcode"); } catch { return ""; }
  const q = QR.create(text, { errorCorrectionLevel: "M" });
  const n = q.modules.size, d = q.modules.data, m = 4;
  let p = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[y * n + x]) p += `M${x + m} ${y + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#111853" d="${p}"/></svg>`;
}
function writeFollowPage() {
  const accounts = [
    config.whatsappChannelUrl ? { id: "whatsapp", name: "WhatsApp Channel", note: "Today's best rates, every day", url: config.whatsappChannelUrl, icon: waIcon } : null,
    config.tiktokUrl ? { id: "tiktok", name: "TikTok", note: "@sendfair", url: config.tiktokUrl, icon: ttIcon } : null,
    config.youtubeUrl ? { id: "youtube", name: "YouTube", note: "@sendfair · daily Shorts", url: config.youtubeUrl, icon: ytIcon } : null,
    config.instagramUrl ? { id: "instagram", name: "Instagram", note: "@sendfair", url: config.instagramUrl, icon: igIcon } : null,
    config.facebookUrl ? { id: "facebook", name: "Facebook", note: "SendFair page", url: config.facebookUrl, icon: fbIcon } : null
  ].filter(Boolean);
  if (!accounts.length) return;
  const followUrl = `${site}/follow/`;
  const qr = qrSvg(followUrl);
  if (qr) write("follow/sendfair-follow-qr.svg", qr);
  const shareText = encodeURIComponent(`Follow SendFair for the best rates to send money home: ${followUrl}`);
  const body = `<section class="block page follow-page"><div class="wrap"><div class="follow-card">
<div class="follow-logo">${tile("#111853", 1.1, 64)}</div>
<h1>Follow SendFair</h1>
<p class="lede">Daily rates to send money home, tips to make every transfer count, and the cost to build back home. Tap a button to follow.</p>
<a class="latest-short" id="sf-latest-short" href="https://www.youtube.com/@sendfair/shorts" target="_blank" rel="noopener" data-follow="latest-short" hidden><span class="ls-img"></span><span class="ls-tx"><small>Today's Short on YouTube</small><strong>Watch the latest rate check</strong><span>Then tap Subscribe 🔔</span></span></a>
<script>(function(){var el=document.getElementById("sf-latest-short");if(!el||!window.fetch)return;fetch("/api/latest-short").then(function(r){return r.json()}).then(function(j){if(!j||!j.id)return;el.href=j.url;if(j.cover){var i=new Image();i.alt="";i.loading="lazy";i.width=90;i.height=160;i.src=j.cover;el.querySelector(".ls-img").appendChild(i);}el.hidden=false;}).catch(function(){});})();</script>
<ul class="follow-list">
${accounts.map((a) => `<li><a class="follow-btn follow-${a.id}" href="${esc(a.url)}" target="_blank" rel="noopener me" data-follow="${a.id}"><span class="follow-ic">${a.icon}</span><span class="follow-tx"><strong>${esc(a.name)}</strong><small>${esc(a.note)}</small></span><span class="follow-go" aria-hidden="true">Follow</span></a></li>`).join("\n")}
</ul>
<div class="follow-more">
<a class="follow-cta" href="${link("../", "")}" data-follow="compare">Compare today's rates</a>
<a class="follow-cta ghost" href="${link("../", "")}#alerts" data-follow="alerts">Get rate alerts by email</a>
</div>
<div class="share follow-share">
<p><strong>Share SendFair</strong></p>
<a href="https://wa.me/?text=${shareText}" target="_blank" rel="noopener">Share on WhatsApp</a>
<button type="button" data-copy="${esc(followUrl)}">Copy link</button>
<span class="share-msg" aria-live="polite"></span>
</div>
${qr ? `<figure class="follow-qr"><img src="sendfair-follow-qr.svg" width="180" height="180" alt="QR code that opens sendfair.africa/follow"><figcaption>Scan to follow. <a href="sendfair-follow-qr.svg" download="sendfair-follow-qr.svg">Download the QR code</a> for posters and flyers.</figcaption></figure>` : ""}
</div></div></section>`;
  const trail = [[config.siteName, ""], ["Follow us", "follow/"]];
  write("follow/index.html", page({ prefix: "../", canonical: "follow/", rank: false,
    title: "Follow SendFair on WhatsApp, TikTok, YouTube, Instagram and Facebook",
    description: "One link to every SendFair account: daily rates to send money home to Africa on WhatsApp, TikTok, YouTube, Instagram and Facebook.",
    jsonld: [crumbs(trail), { "@context": "https://schema.org", "@type": "Organization", name: config.siteName, url: site, sameAs: accounts.map((a) => a.url) }],
    body }));
  urls.push("follow/");
}

function writeBuildPages() {
  const intro = `Pick the country and the house size. The total is materials, trade days and the published permit. Land and the contractor's fee are not included.`;
  const includes = `The receipt covers structure, block walls, roof, windows, doors, plaster, floor and wall tiles, a framed ceiling, paint, kitchen cupboards, wardrobes, wiring, plumbing, a basin, a shower, a kitchen sink, a septic tank, a boundary wall and a gate. The permit is that country's own published fee. On each line you can switch to another published type. Bungalow and maisonette are one floor and two floors of the same floor area. Standard finish is the listed price. Where a published whole-house band exists, it sits beside the receipt and includes a contractor.`;
  const faqs = [
    ["What does this cost include?", "Cement, steel, ballast, sand, blocks, roof sheets or a concrete slab, upper-floor formwork where there is a suspended slab, roof timber, gutters, windows, doors, floor tiles, wall tiles in the wet rooms, ceiling boards and their metal frame, primer and two coats of paint, kitchen cupboards, a fitted wardrobe in each bedroom, wiring, plumbing, a WC, a basin, a shower, a kitchen sink, a water tank, a septic tank, a boundary wall, a gate, the building permit published for that country, and the mason, labourer, carpenter, painter, electrician and plumber days. Materials use the same quantities everywhere. The permit does not: each country keeps its own fee, and a country with no published tariff is left unpriced rather than copied from somewhere else. Where a published list has more than one type, the menu on that line switches the price."],
    ["Can I choose the type of roof, windows or tiles?", "Yes. Roof sheets, blocks, windows, doors, tiles, ceiling boards, paint and several other lines have a menu. The first choice is the figure this page was checked with. Other choices are named types, or the ends of a published price range. A guide tag means the figure was scaled from another country, or that a box or sheet was turned into a price per square metre. Economy and luxury move only the finish lines. A line you pick yourself stays as you picked it."],
    ["What is a bungalow and a maisonette here?", "A bungalow is one floor. A maisonette is two floors of the same total floor area, so the footprint and the roof are smaller and the upper slab and staircase are included. The two prices are not double."],
    ["What is left out?", "The plot of land and the contractor's own fee stay out of the receipt. Appliances stay out. A 10% contingency, a contractor margin where one is published, and the architect's or engineer's fee sit under the receipt and stay off until you include them. A permit with no published tariff is shown and not guessed. Where a published whole-house rate is shown, that band includes a builder and the receipt does not."],
    ["Why might a contractor still quote more?", "Their fee, haulage and a contingency sit on top of this list. Paste their lump sum and the page sets it against the receipt and, where we have one, the published band. If the gap is large, ask which line it pays for. A round sum with no bags, blocks or days is the usual way a quote gets inflated."],
    ["How current are the prices?", `The main prices were last updated on ${BUILD_DATE}. We refresh them monthly. A town away from the city on the page can pay more, especially for sand, ballast and haulage. The steep-or-far switch adds a planning allowance to sand and ballast only. It is not a soil test.`],
    ["Is this a structural design?", "No. The quantities are for a simple rectangular family house so you can budget and check receipts. A structural engineer sizes the steel for your soil and your drawing."]
  ];
  const bodyFor = (id, prefix) => `<section class="block page"><div class="wrap"><div class="prose wide">
<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${link(prefix, "")}">SendFair</a></li><li><a href="${link(prefix, "cost-to-build/")}">Build a house</a></li>${id ? `<li aria-current="page">${esc(buildCosts.countries[id].name)}</li>` : `<li aria-current="page">Calculator</li>`}</ol></nav>
${id ? photoBanner(id, "build") : ""}
<h1>${id ? `Cost to build a house in ${esc(buildCosts.countries[id].name)}` : "House cost calculator"}</h1>
<p class="lede">${esc(intro)}</p>
${id ? convertedNote(id) : ""}
${buildWidget(prefix, id || "kenya")}
${!id ? `<script>(function(){try{var m=JSON.parse(localStorage.getItem("sf-house")||"null");if(m&&m.country&&m.country!=="kenya")location.replace(${JSON.stringify(link("../", "cost-to-build/"))}+m.country+"/");}catch(e){}})();</script>` : ""}
<p class="note">This receipt is materials, trade days and the published permit. Land and the contractor's fee are not included. Trade-day rates are published typical rates, not the legal minimum wage.</p>
<p>${esc(includes)}</p>
${quoteCheckInlineCta(prefix, id)}
${id ? sizeTable(id, prefix) : ""}
${id ? sponsorBox(id, prefix) : ""}
${id && ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda"].includes(id) ? `<p><a href="${link(prefix, `fr/cost-to-build/${id}/`)}">Lire cette page en français</a></p>` : ""}
${id ? guideList(prefix, guidesForCountry(id, "build-a-house", 4), `Guides for building in ${buildCosts.countries[id].name}`) : ""}
${id ? peopleAlsoAsk({ prefix, country: id, topic: "build" }) : ""}
${foldBox(id ? `More for building in ${esc(buildCosts.countries[id].name)}` : "More for building back home", id ? "House sizes, material prices, cities and planning tools" : "Material prices and planning tools", `
${id ? `<h3>By size</h3><ul class="route-links">${[2, 3, 4].map((n) => `<li><a href="${link(prefix, `cost-to-build/${id}/${n}-bedroom/`)}">${n}-bedroom house</a></li>`).join("")}</ul>` : ""}
${id && materialAvail(id).length ? `<h3>Material prices</h3><ul class="route-links">${materialAvail(id).map((m) => `<li><a href="${link(prefix, `cost-to-build/${id}/${m.slug}/`)}">${esc(capFirst(m.name))}</a></li>`).join("")}</ul>` : ""}
${id ? (() => { const rc = regionalFactors.countries[id]; const filled = rc ? Object.entries(rc.cities || {}).filter(([, city]) => city.factor > 0) : []; return filled.length ? `<h3>By city</h3><ul class="route-links">${filled.map(([slug, city]) => `<li><a href="${link(prefix, `cost-to-build/${id}/${slug}/`)}">${esc(city.name)}</a></li>`).join("")}</ul>` : ""; })() : ""}
<h3>Plan and check</h3>
<p class="build-links"><a href="${link(prefix, "cost-to-build/check-your-quote/")}">Check a builder's quote, line by line (free)</a> <a href="${link(prefix, "cost-to-build/material-prices/")}">Material prices</a> <a href="${link(prefix, "cost-to-build/materials-index/")}">Materials Price Index</a> <a href="${link(prefix, "cost-to-build/labour-costs/")}">Labour costs by country</a> <a href="${link(prefix, "cost-to-build/same-house/")}">The same 3-bedroom bungalow in every country</a> <a href="${link(prefix, "guides/build-a-house/building-permits/")}">Building permits, country by country</a> <a href="${link(prefix, "cost-to-build/what-this-receipt-is/")}">What this receipt prices</a></p>
<p><a href="${link(prefix, "cost-to-build/survey/")}">Built back home? Tell us what it cost (2-minute survey)</a></p>
<p><a href="${link(prefix, "downloads/building-from-abroad-checklist/")}"><strong>Free checklist: building back home from abroad</strong></a> · <a href="${link(prefix, "cost-to-build/stage-payments/")}">Plan payments to your builder, stage by stage</a>${id && LAND_GUIDES[id] ? ` · <a href="${link(prefix, `guides/buying-land/${id}/`)}">Buying land in ${esc(LAND_GUIDES[id].name)} safely</a>` : ""}</p>
`)}
<div id="countries">${foldBox(id ? "Other countries" : "All countries", "The same calculator for each country", `<ul class="route-links">${Object.keys(buildCosts.countries).map((cid) => `<li><a href="${link(prefix, `cost-to-build/${cid}/`)}">${esc(buildCosts.countries[cid].name)}</a></li>`).join("")}</ul>`)}</div>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>`;
  write("cost-to-build/index.html", page({
    prefix: "../", canonical: "cost-to-build/", buildPage: true, rank: false, og: "home",
    title: `House building cost calculator for Africa (${new Date(NOW).getUTCFullYear()}) · ${config.siteName}`,
    description: "Estimate a house in Nigeria, Kenya, Ghana and 14 other African countries. Switch roof sheets, windows, doors, tiles, ceiling and paint. No land or contractor's fee.",
    jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"]]), appLd("SendFair house calculator", `${site}/cost-to-build/`, "Estimate the materials, trade days, finish, plot works and permit for a simple house.")],
    body: bodyFor(null, "../")
  }));
  urls.push("cost-to-build/");
  for (const id of Object.keys(buildCosts.countries)) {
    const c = buildCosts.countries[id];
    const rel = `cost-to-build/${id}/`;
    const alts = ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda"].includes(id)
      ? [{ lang: "en", href: `${site}/${rel}` }, { lang: "fr", href: `${site}/fr/${rel}` }, { lang: "x-default", href: `${site}/${rel}` }]
      : [];
    write(rel + "index.html", page({
      prefix: "../../", canonical: rel, buildPage: true, rank: false, og: `/og/house.png?c=${id}`, alternates: alts,
      title: fitTitle([`Cost to build a house in ${c.name} (${new Date(NOW).getUTCFullYear()}): calculator`, `Cost to build a house in ${c.name} (${new Date(NOW).getUTCFullYear()})`], 50) + ` · ${config.siteName}`,
      description: (() => {
        const est = BC.estimate(buildCosts, id, 110, 1, midmarket.rates || {});
        const generic = `What a house costs to build in ${c.name}, with a choice of roof sheets, windows, doors, tiles, ceiling and paint. No land or contractor's fee. Updated ${BUILD_DATE}.`;
        if (!est || !(est.total > 0)) return generic;
        const amt = plain(R.money(est.total, est.currency));
        return fitDescription([
          `A 3-bedroom bungalow in ${c.city || c.name} costs about ${amt} to build. Change the roof, windows, tiles and paint. Excludes land and contractor's fee.`,
          `A 3-bedroom bungalow in ${c.name} costs about ${amt} to build, without land or the contractor's fee. Change the finishes and see the total.`,
          generic
        ]);
      })(),
      jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], [c.name, rel]]), appLd(`House calculator for ${c.name}`, `${site}/${rel}`, `Estimate a simple house in ${c.name}, with that country's prices and permit fee.`)],
      body: bodyFor(id, "../../")
    }));
    urls.push(rel);
  }
  writeMaterialPrices();
  writeMaterialPricePages();
  writeStagePlanner();
  writeSameHouse();
  writeReceiptPage();
  writeFrenchHouses();
  writeRegionPages();
  quoteCheckPage(null);
  for (const id of Object.keys(buildCosts.countries)) quoteCheckPage(id);
}

function writeReceiptPage() {
  const en = "cost-to-build/what-this-receipt-is/";
  const fr = "fr/cost-to-build/what-this-receipt-is/";
  const alts = [
    { lang: "en", href: `${site}/${en}` },
    { lang: "fr", href: `${site}/${fr}` },
    { lang: "x-default", href: `${site}/${en}` }
  ];
  write(en + "index.html", page({
    prefix: "../../", canonical: en, buildPage: false, rank: false, og: "home", alternates: alts,
    title: `What this receipt prices · ${config.siteName}`,
    description: "The house receipt prices a block-and-sheet house built with site trades. Factory systems are a different product, and this page states no saving.",
    jsonld: [crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["What this receipt prices", en]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${link("../../", "")}">SendFair</a></li><li><a href="${link("../../", "cost-to-build/")}">Build a house</a></li><li aria-current="page">What this receipt prices</li></ol></nav>
<h1>What this receipt prices</h1>
<p class="lede">A simple house of block walls, a sheet roof or a concrete slab where that is the local roof, site-mixed concrete, and the trade days on the list. It is the list to match against deliveries.</p>
<p>These are different products. This receipt does not price them:</p>
<ul>
<li>Precast panels cast in a factory and lifted into place.</li>
<li>Light-gauge steel frames.</li>
<li>Volumetric modules, finished rooms delivered whole.</li>
<li>Buildings made from shipping containers.</li>
<li>Walls printed on site.</li>
</ul>
<p>A contractor who proposes one of those should price that system on its own drawing. Their lump sum and this receipt are not the same house. This page states no saving, because a difference depends on the drawing, the factory and the road to the plot.</p>
<p>The receipt also leaves out the plot of land, the contractor's fee, and the architect's or engineer's fee. <a href="${link("../../", "cost-to-build/")}">Open the calculator</a>.</p>
<p><a href="${link("../../", fr)}">Lire cette page en français</a></p>
</article></div></section>`
  }));
  urls.push(en);
  write(fr + "index.html", page({
    prefix: "../../../", canonical: fr, buildPage: false, rank: false, og: "home", lang: "fr", alternates: alts,
    title: `Ce que ce reçu chiffre · ${config.siteName}`,
    description: "Le reçu chiffre une maison en blocs et en tôles, bâtie avec les corps de métier sur le chantier. Un système d'usine est un autre produit. Cette page n'annonce aucune économie.",
    jsonld: [crumbs([[config.siteName, ""], ["Construire", "cost-to-build/"], ["Ce que ce reçu chiffre", fr]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
<nav class="crumbs" aria-label="Fil d'Ariane"><ol><li><a href="${link("../../../", "")}">SendFair</a></li><li><a href="${link("../../../", "cost-to-build/")}">Construire une maison</a></li><li aria-current="page">Ce que ce reçu chiffre</li></ol></nav>
<h1>Ce que ce reçu chiffre</h1>
<p class="lede">Une maison simple : murs en blocs, toiture en tôles ou dalle béton là où c'est la toiture locale, béton préparé sur place, et les jours de métier de la liste. C'est la liste à rapprocher des livraisons.</p>
<p>Ce sont d'autres produits. Ce reçu ne les chiffre pas :</p>
<ul>
<li>Des panneaux préfabriqués coulés en usine et posés à la grue.</li>
<li>Une ossature en acier léger.</li>
<li>Des modules volumétriques, des pièces finies livrées entières.</li>
<li>Un bâtiment fait de conteneurs.</li>
<li>Des murs imprimés sur le chantier.</li>
</ul>
<p>Un entrepreneur qui en propose un doit chiffrer ce système sur son propre plan. Sa somme et ce reçu ne décrivent pas la même maison. Cette page n'annonce aucune économie : l'écart dépend du plan, de l'usine et de la route jusqu'au terrain.</p>
<p>Le reçu laisse aussi de côté le terrain, la marge de l'entrepreneur, et les honoraires de l'architecte ou de l'ingénieur. <a href="${link("../../../", "cost-to-build/senegal/")}">Ouvrir le calculateur</a>.</p>
<p><a href="${link("../../../", en)}">Read this page in English</a></p>
</article></div></section>`
  }));
  urls.push(fr);
}

function writeFrenchHouses() {
  const ids = ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda"];
  const nameIn = { senegal: "au Sénégal", ivorycoast: "en Côte d'Ivoire", mali: "au Mali", cameroon: "au Cameroun", drc: "en RD Congo", rwanda: "au Rwanda" };
  const intro = "Un reçu pour une maison simple : structure, murs en blocs, toiture, fenêtres, portes, carrelage, plafond, peinture, cuisine, placards, électricité, plomberie, fosse septique, mur de clôture et portail. Le permis est le tarif publié dans le pays. Le terrain et la marge de l'entrepreneur ne sont pas dans le reçu. Le standard est le prix affiché. Économie et luxe ne changent que les finitions.";
  const faqs = [
    ["Que contient ce reçu ?", "Le ciment, l'acier, le sable, le gravier, les blocs, la toiture, les menuiseries, le carrelage, la peinture, la cuisine, les placards, les réseaux, une fosse, un mur de clôture, un portail, le permis publié et les jours de métier. Les quantités sont les mêmes partout. Le permis garde le tarif du pays."],
    ["Qu'est-ce qui reste dehors ?", "Le terrain, la marge de l'entrepreneur, les imprévus et les honoraires. Ils peuvent s'afficher sous le reçu sans le modifier. Une étude de sol, un bornage, l'eau au-delà du réservoir, l'électricité, un mur de soutènement, le mouvement des prix et les intérêts d'un prêt restent aussi dehors, sans chiffre."],
    ["Comment envoyer l'argent ?", "Chaque groupe du reçu a un lien vers la comparaison de transfert pour cette étape. La somme mensuelle sur douze mois est une répartition égale. Un chantier paie le gros œuvre d'abord."]
  ];
  for (const id of ids) {
    const c = buildCosts.countries[id];
    if (!c) continue;
    const rel = `fr/cost-to-build/${id}/`;
    const en = `cost-to-build/${id}/`;
    const alts = [{ lang: "fr", href: `${site}/${rel}` }, { lang: "en", href: `${site}/${en}` }, { lang: "x-default", href: `${site}/${en}` }];
    write(rel + "index.html", page({
      prefix: "../../../", canonical: rel, buildPage: true, rank: false, og: "home", lang: "fr", alternates: alts,
      title: `Coût pour construire une maison ${nameIn[id]} · ${config.siteName}`,
      description: `Reçu pour une maison simple ${nameIn[id]}, avec les quantités, le permis publié et le lien pour envoyer chaque étape. Sans le terrain ni la marge de l'entrepreneur.`,
      jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Construire", "cost-to-build/"], [c.name, rel]])],
      body: `<section class="block page"><div class="wrap"><div class="prose wide">
<nav class="crumbs" aria-label="Fil d'Ariane"><ol><li><a href="${link("../../../", "")}">SendFair</a></li><li><a href="${link("../../../", "cost-to-build/")}">Construire une maison</a></li><li aria-current="page">${esc(nameIn[id].replace(/^(au|en) /, ""))}</li></ol></nav>
<h1>Coût pour construire une maison ${esc(nameIn[id])}</h1>
<p class="lede">${esc(intro)}</p>
<p>Cette page et le reçu sont en français. <a href="${link("../../../", en)}">Read this page in English</a>.</p>
${buildWidget("../../../", id, "fr")}
${sponsorBox(id, "../../../", "fr")}
<p class="build-links"><a href="${link("../../../", "cost-to-build/material-prices/")}">Prix des matériaux</a> <a href="${link("../../../", "cost-to-build/same-house/")}">La même maison</a> <a href="${link("../../../", "fr/cost-to-build/what-this-receipt-is/")}">Ce que ce reçu chiffre</a></p>
<h2>Autres pays en français</h2>
<ul class="route-links">${ids.filter((x) => x !== id).map((x) => `<li><a href="${link("../../../", `fr/cost-to-build/${x}/`)}">${esc(nameIn[x])}</a></li>`).join("")}</ul>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>`
    }));
    urls.push(rel);
  }
}

function moneyPlain(n, cur) {
  return esc(plain(R.money(n, cur)));
}

function writeMaterialPrices() {
  const rates = midmarket.rates || {};
  const materials = [
    ["cement", "Cement, 50kg", "per bag"],
    ["steel", "Steel", "per kg"],
    ["blocks", "Blocks", "each"],
    ["sand", "Sand", "per m³"],
    ["mason", "Mason", "per day"]
  ];
  const rows = Object.keys(buildCosts.countries).map((id) => {
    const c = buildCosts.countries[id];
    const cells = materials.map(([key, label]) => {
      const priced = BC.priceOf(buildCosts, id, key, rates);
      const choices = BC.choicesFor(buildCosts, id, key, rates);
      if (!priced) return `<tr><td>${esc(label)}</td><td>No price this month</td><td></td><td></td></tr>`;
      const distinct = choices.map((o) => o.price).filter((n, i, a) => a.indexOf(n) === i);
      const range = distinct.length > 1 ? `${moneyPlain(Math.min(...distinct), c.currency)} – ${moneyPlain(Math.max(...distinct), c.currency)}` : "One listed price";
      const lead = priced.quoted ? "Listed price. " : "";
      return `<tr><td>${esc(label)}</td><td class="num">${moneyPlain(priced.price, c.currency)}</td><td>${range}</td><td>${esc(lead + priced.source)}</td></tr>`;
    }).join("");
    return `<section class="mp-country" id="mp-${id}" data-id="${id}"><h2>${esc(c.name)}</h2><p>${esc(c.city)}. Updated ${esc(BUILD_DATE)}.</p><div class="table-wrap"><table class="rates-table price-sheet"><thead><tr><th>Material</th><th>Price in the receipt</th><th>Published range</th><th>Source</th></tr></thead><tbody>${cells}</tbody></table></div></section>`;
  }).join("");
  // One country at a time, picked from a list (lean pass, Dec 2026). Without script every country shows.
  const mpIds = Object.keys(buildCosts.countries).sort((a, b) => buildCosts.countries[a].name.localeCompare(buildCosts.countries[b].name));
  const mpPicker = `<p class="mp-pick"><label for="sf-mp">Country</label><select id="sf-mp">${mpIds.map((id) => `<option value="${id}"${id === "kenya" ? " selected" : ""}>${esc(buildCosts.countries[id].name)}</option>`).join("")}</select></p>`;
  const mpScript = `<script>(function(){var s=document.getElementById("sf-mp");if(!s)return;var all=[].slice.call(document.querySelectorAll(".mp-country"));
function show(id){all.forEach(function(x){x.hidden=x.getAttribute("data-id")!==id;});}
var h=location.hash.replace("#mp-","");if(h&&document.getElementById("mp-"+h))s.value=h;else{try{var m=JSON.parse(localStorage.getItem("sf-house")||"null");if(m&&m.country&&document.getElementById("mp-"+m.country))s.value=m.country;}catch(e){}}
show(s.value);s.addEventListener("change",function(){show(s.value);if(history.replaceState)history.replaceState(null,"","#mp-"+s.value);});})();</script>`;
  const rel = "cost-to-build/material-prices/";
  write(rel + "index.html", page({
    prefix: "../../", canonical: rel, buildPage: false, rank: false, og: "home",
    title: `Building material prices in Africa (${new Date(NOW).getUTCFullYear()}) · ${config.siteName}`,
    description: `Cement, steel, blocks, sand and a mason's day in each country SendFair prices, with the source and the date. Updated ${BUILD_DATE}.`,
    jsonld: [crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Material prices", rel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${link("../../", "")}">SendFair</a></li><li><a href="${link("../../", "cost-to-build/")}">Build a house</a></li><li aria-current="page">Material prices</li></ol></nav>
<h1>Material prices inside the house receipt</h1>
<p class="lede">Cement, steel, blocks, sand and a mason's day. The price is the one the house calculator uses. A range appears only when that line publishes more than one type. A guide was scaled from another country's figure, or read from a single list. Updated ${esc(BUILD_DATE)}.</p>
${mpPicker}
${rows}
${mpScript}
<p><a href="${link("../../", "cost-to-build/")}">Open the house calculator</a> to see these prices turned into bags, bars and days.</p>
</article></div></section>`
  }));
  urls.push(rel);
}

// One page per material per country for the exact searches people type ("price of cement in
// Kenya", "price of a lorry of sand in Nairobi"). Same prices and sources as the calculator. No
// structural quantities (handbook rule): the calculator gives a planning take-off, an engineer the rest.
const MATERIAL_PAGES = [
  { key: "cement", slug: "price-of-cement", name: "cement", h: "a 50kg bag of cement", unit: "per 50kg bag", q: (c) => `How much is a bag of cement in ${c}?` },
  { key: "steel", slug: "price-of-steel-bars", name: "steel bars", h: "steel reinforcement bar", unit: "per kg", bar: true, q: (c) => `How much is a 12mm steel bar in ${c}?` },
  { key: "blocks", slug: "price-of-blocks", name: "building blocks", h: "a building block", unit: "each", q: (c) => `How much is a building block in ${c}?` },
  { key: "sand", slug: "price-of-sand", name: "sand", h: "building sand", unit: "per m³", q: (c) => `How much is a lorry of sand in ${c}?` },
  { key: "ballast", slug: "price-of-ballast", name: "ballast", h: "ballast (aggregate)", unit: "per m³", q: (c) => `How much is a lorry of ballast in ${c}?` },
  { key: "roof", slug: "price-of-roofing-sheets", name: "roofing sheets", h: "roofing sheets", unit: "per m² of cover", q: (c) => `How much are roofing sheets in ${c}?` },
  { key: "tiles", slug: "price-of-tiles", name: "floor tiles", h: "ceramic floor tiles", unit: "per m²", q: (c) => `How much do floor tiles cost in ${c}?` },
  { key: "mason", slug: "mason-day-rate", name: "a mason", h: "a mason's day", unit: "per day", q: (c) => `How much does a mason charge per day in ${c}?` }
];
// Kenya, Nigeria and Ghana since 21 Nov 2026; every other country since 6 Dec 2026, but only for items
// that country prices itself (its own `items`), never a price borrowed or scaled from another country.
const MATERIAL_LEGACY = ["kenya", "nigeria", "ghana"];
const MATERIAL_PAGE_COUNTRIES = Object.keys(buildCosts.countries || {});
const materialAvail = (id) => { const c = buildCosts.countries[id]; if (!c) return []; const a = MATERIAL_PAGES.filter((m) => BC.priceOf(buildCosts, id, m.key, midmarket.rates || {}) && (MATERIAL_LEGACY.includes(id) || (c.items && c.items[m.key]))); return a.length >= 2 ? a : []; };
const materialWhere = (c) => (c.city && !/national/i.test(c.city) ? c.city : c.name);
function writeMaterialPricePages() {
  const rates = midmarket.rates || {};
  const year = new Date(NOW).getUTCFullYear();
  const conv = (n, from, to) => rates[from] && rates[to] ? n / rates[from] * rates[to] : null;
  for (const id of MATERIAL_PAGE_COUNTRIES) {
    const c = buildCosts.countries[id];
    if (!c) continue;
    const prefix = "../../../";
    const avail = materialAvail(id);
    for (const m of avail) {
      const rel = `cost-to-build/${id}/${m.slug}/`;
      const priced = BC.priceOf(buildCosts, id, m.key, rates);
      const choices = BC.choicesFor(buildCosts, id, m.key, rates);
      const prices = choices.map((o) => o.price).filter((n, i, a) => a.indexOf(n) === i);
      const lo = Math.min(...prices), hi = Math.max(...prices);
      const money = (n) => moneyPlain(n, c.currency);
      const abroad = ["GBP", "USD", "EUR"].map((cur) => { const v = conv(priced.price, c.currency, cur); return v ? plain(R.money(v, cur)) : null; }).filter(Boolean);
      const barLine = m.bar && buildCosts.barKg ? ` A 12m length of 12mm bar (about ${buildCosts.barKg} kg) works out at about ${money(priced.price * buildCosts.barKg)}.` : "";
      const label = priced.guide || !priced.quoted ? "guide" : "listed price";
      const lorryM = /([A-Z]{3} [\d,]+\s*[–-]\s*[\d,]+) for an? ([\w-]+ lorry)/.exec(priced.source || "");
      const lorryLine = lorryM ? ` A full ${lorryM[2]} was listed at ${lorryM[1].replace(/\s*[–-]\s*/, "–")}.` : "";
      const answer = `${capFirst(m.h)} costs about ${money(priced.price)} ${m.unit} in ${materialWhere(c)}${prices.length > 1 ? `, with listed options from ${money(lo)} to ${money(hi)}` : ""}.${barLine}${lorryLine}`;
      const optionRows = (choices.length ? choices : [{ name: m.name, price: priced.price, source: priced.source, url: priced.url }]).map((o) => `<tr><td>${esc(o.name || capFirst(m.name))}</td><td class="num">${money(o.price)}</td><td>${esc(o.source || priced.source)}${o.url ? ` <a href="${esc(o.url)}" rel="nofollow noopener" target="_blank">source</a>` : ""}</td></tr>`).join("");
      const others = MATERIAL_PAGE_COUNTRIES.filter((x) => x !== id && materialAvail(x).includes(m));
      const siblings = avail.filter((x) => x !== m);
      const faqs = [
        [(/lorry/.test(m.q(c.name)) && !lorryM) ? `How much is ${m.name} per cubic metre in ${c.name}?` : m.q(c.name), answer + ` Checked ${lineDate(id, m.key)}; prices are ${c.pricesDated ? `dated ${c.pricesDated}` : "from published lists"}.`],
        [`What is that in pounds or dollars?`, abroad.length ? `At today's mid-market rate, ${money(priced.price)} is about ${abroad.join(", ")}. Your transfer service's rate will be a little lower; compare it on SendFair before you send.` : `Use the SendFair rate pages for today's rate.`],
        [`How much ${m.name} does a house need?`, `It depends on the drawings, the soil and the engineer's design. SendFair's house calculator gives a planning take-off for a simple house, but for foundations, slabs and columns use your engineer's bill of quantities.`],
        [`Why do prices differ between shops?`, `Brand, grade, transport to site and the quantity you buy all move the price. Ask for a written quote that names the brand and the delivery charge, and compare it with the range here.`]
      ];
      const trail = [[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], [c.name, `cost-to-build/${id}/`], [capFirst(m.name), rel]];
      const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, trail)}
<h1>Price of ${esc(m.name)} in ${esc(c.name)} (${year})</h1>
<p class="lede"><strong>${answer}</strong> ${abroad.length ? `That is about ${esc(abroad.join(" / "))} at today's mid-market rate.` : ""} Checked ${esc(lineDate(id, m.key))}${c.pricesDated ? `, prices dated ${esc(c.pricesDated)}` : ""}. This is a ${label}, not a quote.</p>
<div class="table-wrap"><table class="rates-table price-sheet"><caption>${esc(capFirst(m.name))} in ${esc(materialWhere(c))}, ${esc(m.unit)}</caption><thead><tr><th>Option</th><th class="num">Price (${esc(c.currency)})</th><th>Source and date</th></tr></thead><tbody>${optionRows}</tbody></table></div>
<p>Prices include no delivery to site unless the source says so. Ask for a written quote that names the brand and the delivery charge.</p>
<h2>Plan the whole build</h2>
<p><a class="btn" href="${link(prefix, `cost-to-build/${id}/`)}">Price a whole house in ${esc(c.name)}</a> <a class="btn btn-ghost" href="${link(prefix, "cost-to-build/stage-payments/")}">Plan payments to your builder</a></p>
<p>Sending money for materials? <a href="${link(prefix, hubPath(receiverById[id] || { id }))}">Compare what arrives in ${esc(c.name)} today</a>.</p>
<h2>Other prices in ${esc(c.name)}</h2>
<ul class="route-links">${siblings.map((x) => `<li><a href="${link(prefix, `cost-to-build/${id}/${x.slug}/`)}">${esc(capFirst(x.name))}</a></li>`).join("")}</ul>
${others.length ? `<h2>${esc(capFirst(m.name))} in other countries</h2><ul class="route-links">${others.map((x) => `<li><a href="${link(prefix, `cost-to-build/${x}/${m.slug}/`)}">${esc(buildCosts.countries[x].name)}</a></li>`).join("")}</ul>` : ""}
<h2>Questions</h2>
${faqs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("\n")}
</article></div></section>`;
      write(rel + "index.html", page({
        prefix, canonical: rel, buildPage: false, rank: false, og: "home",
        title: fitTitle([`Price of ${m.name} in ${c.name} (${year})`, `${capFirst(m.name)} price in ${c.name} (${year})`], 52) + ` · ${config.siteName}`,
        description: `${answer} Sources and dates for every price, checked ${lineDate(id, m.key)}.`.slice(0, 160),
        jsonld: [faqLd(faqs), crumbs(trail)],
        body
      }));
      urls.push(rel);
    }
  }
}

// "Pay your builder in stages": split a build budget into stages, see when each payment is due, what
// it is in the currency you earn, and open the comparison for exactly that amount. Planning split only:
// the contract's payment schedule comes first.
const BUILD_STAGES = read("data/build-stages.json");
function writeStagePlanner() {
  const rates = midmarket.rates || {};
  const rel = "cost-to-build/stage-payments/", prefix = "../../";
  const countries = Object.keys(buildCosts.countries).map((id) => {
    const est = BC.estimate(buildCosts, id, 110, 1, rates);
    return est ? { id, name: buildCosts.countries[id].name, cur: est.currency, est: Math.round(est.total / 1000) * 1000 } : null;
  }).filter(Boolean);
  const senders = corridors.senders.map((x) => ({ id: x.id, name: capFirst(x.short), cur: x.currency }));
  const data = { countries, senders, rates, stages: BUILD_STAGES, root: prefix, routes: Object.fromEntries(corridors.senders.flatMap((x) => corridors.receivers.map((r) => [`${x.id}-${r.id}`, corridorPath(x, r)]))) };
  const faqs = [
    ["How should I pay a builder when I'm abroad?", "In stages, against work you can see: photos, a video call or a trusted person on site. Agree the stages and amounts in the contract, and never pay far ahead of the work."],
    ["What percentage is each stage?", "It varies with the design and the contract. This planner starts from a common split (foundation 15%, walls 25%, roof 15%, finishes 30%, services 15%) that you can change. Your contract's schedule comes first."],
    ["When should I send each payment?", "A few days before the stage is due, so the money has arrived. Set a rate alert and send when the rate is good, not on the day the builder asks."],
    ["Is the budget here a quote?", "No. It starts from SendFair's estimate for a simple 3-bedroom bungalow (110 m²) without land or a contractor's fee. Type your own budget or your builder's quote total."]
  ];
  const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, [[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Pay your builder in stages", rel]])}
<h1>Pay your builder in stages</h1>
<p class="lede">Split your build budget into stages, see when each payment is due and what it is in the currency you earn, then compare the best service for exactly that amount. Free; nothing is sent anywhere.</p>
<form class="sp-form" id="sp-form" onsubmit="return false">
<label>Building in<select id="sp-country"></select></label>
<label>Sending from<select id="sp-sender"></select></label>
<label><span>Budget (<span id="sp-cur">KES</span>)</span><input id="sp-budget" type="number" min="0" step="1000" inputmode="numeric"></label>
<label>First payment<input id="sp-start" type="month"></label>
</form>
<p class="note" id="sp-estnote"></p>
<div class="table-wrap"><table class="rates-table sp-table"><thead><tr><th scope="col">Stage</th><th scope="col" class="num">Share</th><th scope="col" class="num">Months</th><th scope="col" class="num">Amount</th><th scope="col">Send by</th><th scope="col" class="num">About</th><th scope="col"></th></tr></thead><tbody id="sp-rows"></tbody><tfoot><tr><th scope="row">Total</th><td class="num" id="sp-pct"></td><td></td><td class="num" id="sp-total"></td><td></td><td class="num" id="sp-total-abroad"></td><td></td></tr></tfoot></table></div>
<p class="note" id="sp-warn" role="status"></p>
<p><button type="button" class="btn btn-ghost" id="sp-print">Print or save as PDF</button> <a class="btn btn-ghost" href="${link(prefix, "")}#alerts">Get a rate alert before each payment</a></p>
<p class="note">"About" uses today's mid-market rate; the amount you send will be a little more after the service's margin. The split is a planning guide, not a rule: your contract's payment schedule comes first. Pay against work done and seen, never far ahead.</p>
<p><a href="${link(prefix, "downloads/building-from-abroad-checklist/")}">Get the free building-from-abroad checklist</a></p>
<h2>Before the first payment</h2>
<ul>
<li>Get drawings and a bill of quantities, and a soil test before the foundation.</li>
<li>Put the stages, amounts and what "done" means for each stage in the contract.</li>
<li>Ask for photos or a video call at the end of each stage; have someone you trust visit.</li>
<li>Check the builder's quote line by line against <a href="${link(prefix, "cost-to-build/")}">local prices</a>.</li>
</ul>
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>
<script>window.SF_SP=${JSON.stringify(data).replace(/</g, "\\u003c")};</script>
<script>
(function(){var D=window.SF_SP,$=function(i){return document.getElementById(i)},st={};
function load(){try{st=JSON.parse(localStorage.getItem("sf-stages")||"{}")}catch(e){st={}}}
function save(){try{localStorage.setItem("sf-stages",JSON.stringify(st))}catch(e){}}
function fmt(n,c){return c+" "+Math.round(n).toLocaleString("en")}
function country(){return D.countries.filter(function(c){return c.id===$("sp-country").value})[0]}
function sender(){return D.senders.filter(function(s){return s.id===$("sp-sender").value})[0]}
function conv(n,from,to){var r=D.rates;return r[from]&&r[to]?n/r[from]*r[to]:null}
load();
$("sp-country").innerHTML=D.countries.map(function(c){return '<option value="'+c.id+'">'+c.name+'</option>'}).join("");
$("sp-sender").innerHTML=D.senders.map(function(s){return '<option value="'+s.id+'">'+s.name+'</option>'}).join("");
$("sp-country").value=st.country||"kenya";$("sp-sender").value=st.sender||"uk";
var now=new Date(),ym=now.getFullYear()+"-"+String(now.getMonth()+2>12?1:now.getMonth()+2).padStart(2,"0");
if(now.getMonth()===11)ym=(now.getFullYear()+1)+"-01";
$("sp-start").value=st.start||ym;
var stages=(st.stages&&st.stages.length===D.stages.length)?st.stages:D.stages.map(function(x){return{pct:x[1],months:x[2]}});
function setBudget(force){var c=country();if(force||!(st.budget>0)||st.country!==c.id){$("sp-budget").value=c.est}else $("sp-budget").value=st.budget;$("sp-cur").textContent=c.cur;$("sp-estnote").textContent="Starting budget: SendFair's estimate for a simple 3-bedroom bungalow (110 m²) in "+c.name+", "+fmt(c.est,c.cur)+", no land or contractor's fee. Type your own budget or your builder's quote total."}
function render(){var c=country(),s=sender(),b=parseFloat($("sp-budget").value)||0,start=($("sp-start").value||ym).split("-"),y=+start[0],m=+start[1]-1,tp=0,ta=0,rows="";
stages.forEach(function(x,i){var amt=b*x.pct/100,ab=conv(amt,c.cur,s.cur),d=new Date(Date.UTC(y,m,1)),when=d.toLocaleDateString("en-GB",{month:"short",year:"numeric",timeZone:"UTC"});tp+=x.pct;ta+=ab||0;
var route=D.routes[s.id+"-"+c.id],href=route&&ab?D.root+route+"?amount="+Math.ceil(ab*1.02/10)*10:"";
rows+='<tr><th scope="row">'+D.stages[i][0]+'</th><td class="num"><input aria-label="Share for '+D.stages[i][0]+'" class="sp-in" data-i="'+i+'" data-k="pct" type="number" min="0" max="100" value="'+x.pct+'">%</td><td class="num"><input aria-label="Months for '+D.stages[i][0]+'" class="sp-in" data-i="'+i+'" data-k="months" type="number" min="0" max="24" value="'+x.months+'"></td><td class="num">'+fmt(amt,c.cur)+'</td><td>'+when+'</td><td class="num">'+(ab?fmt(ab,s.cur):"–")+'</td><td>'+(href?'<a class="go" '+'hr'+'ef="'+href+'">Compare</a>':"")+'</td></tr>';
m+=Math.max(0,+x.months||0)});
$("sp-rows").innerHTML=rows;$("sp-pct").textContent=tp+"%";$("sp-total").textContent=fmt(b*tp/100,c.cur);$("sp-total-abroad").textContent=ta?fmt(ta,s.cur):"–";
$("sp-warn").textContent=tp===100?"":"The shares add up to "+tp+"%, not 100%.";
st={country:c.id,sender:s.id,budget:b,start:$("sp-start").value,stages:stages};save()}
$("sp-rows").addEventListener("input",function(e){var t=e.target;if(!t.classList.contains("sp-in"))return;stages[+t.getAttribute("data-i")][t.getAttribute("data-k")]=Math.max(0,parseFloat(t.value)||0);clearTimeout(window.__spT);window.__spT=setTimeout(function(){var f=document.activeElement&&document.activeElement.getAttribute("data-i")+document.activeElement.getAttribute("data-k");render();if(f){var el=document.querySelector('.sp-in[data-i="'+f.charAt(0)+'"][data-k="'+f.slice(1)+'"]');if(el){el.focus();var v=el.value;el.value="";el.value=v}}},500)});
$("sp-country").addEventListener("change",function(){setBudget(true);render()});
["sp-sender","sp-budget","sp-start"].forEach(function(id){$(id).addEventListener("input",render)});
$("sp-print").addEventListener("click",function(){window.print()});
setBudget(false);render()})();
</script>`;
  write(rel + "index.html", page({
    prefix, canonical: rel, buildPage: false, rank: false, og: "home",
    title: `Pay your builder in stages: payment planner · ${config.siteName}`,
    description: "Split a house budget into building stages, see when each payment is due and what it is in pounds, dollars or euros, and the best transfer for each one.",
    jsonld: [faqLd(faqs), crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["Pay your builder in stages", rel]]), appLd("Builder payment planner", `${site}/${rel}`, "Plan stage payments for a house build in Africa and compare transfer costs for each payment.")],
    body
  }));
  urls.push(rel);
}

function writeSameHouse() {
  const rates = midmarket.rates || {};
  const rows = Object.keys(buildCosts.countries).map((id) => {
    const est = BC.estimate(buildCosts, id, 110, 1, rates);
    if (!est) return "";
    const per = est.total / 110;
    const band = est.band ? `${moneyPlain(est.band.perLow, est.currency)} – ${moneyPlain(est.band.perHigh, est.currency)} a m², includes a contractor` : "No published band in this check";
    const why = est.country.why || "No separate published reason in this check. The receipt is materials, labour and the permit.";
    return `<tr><th scope="row"><a href="${link("../../", `cost-to-build/${id}/`)}">${esc(est.country.name)}</a></th><td>${esc(est.country.city)}</td><td class="num">${moneyPlain(est.total, est.currency)}</td><td class="num">${moneyPlain(per, est.currency)}</td><td>${band}</td><td>${esc(why)}</td></tr>`;
  }).join("");
  const rel = "cost-to-build/same-house/";
  write(rel + "index.html", page({
    prefix: "../../", canonical: rel, buildPage: false, rank: false, og: "home",
    title: `What the same 3-bedroom bungalow costs · ${config.siteName}`,
    description: "One 3-bedroom bungalow, 110 square metres, one floor, priced in every country SendFair covers. The receipt leaves out land and the contractor's fee.",
    jsonld: [crumbs([[config.siteName, ""], ["Cost to build a house", "cost-to-build/"], ["The same house", rel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">
<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="${link("../../", "")}">SendFair</a></li><li><a href="${link("../../", "cost-to-build/")}">Build a house</a></li><li aria-current="page">The same house</li></ol></nav>
<h1>The same 3-bedroom bungalow in every country</h1>
<p class="lede">110 m², one floor, standard finish, the same quantities. The receipt is materials, trade days, the finish, the plot works and that country's permit. Land and the contractor's fee are not in it. A published band, where we have one, is a whole-house rate and includes a contractor. Updated ${esc(BUILD_DATE)}.</p>
<p>Heirstone's 2026 note, <a href="https://www.heirstoneconsulting.com/pages/report-africa-construction-costs">Nine cities, one square metre</a>, finds a different expensive layer in each city. In Lagos it is the contractor's margin and the cost of a slow loan. In Nairobi and Dar es Salaam it is duty and VAT on imported cement. In Kinshasa it is haulage. In Casablanca the cost of borrowing is the low end of that set, about 5% of the hard cost on a two-year loan. Those notes explain the city. They are not added to the receipt.</p>
<div class="table-wrap"><table class="rates-table same-house"><caption>3-bedroom bungalow, 110 m², one floor</caption><thead><tr><th>Country</th><th>City on the price list</th><th class="num">Receipt</th><th class="num">Receipt a m²</th><th>Published band</th><th>Why the city costs what it does</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>Compare a receipt with another receipt. A band is a different kind of number. <a href="${link("../../", "cost-to-build/")}">Open the calculator</a> to change the size, the finish or the floors.</p>
</article></div></section>`
  }));
  urls.push(rel);
}

// Homepage: one compact "Where are you sending?" block in place of the long route lists. Every route
// stays one click away through the country hubs and the all-routes page (send-money-to/).
// Photo cards for the most-used countries (SITE_PHOTOS.home). The country name is the link text, so the photo has empty alt text.
function placeCards(prefix) {
  const list = (SITE_PHOTOS.home || []).map((id) => [receiverById[id], photoOf(id, "hub")]).filter(([r, c]) => r && c);
  if (!list.length) return "";
  return `<ul class="place-cards">${list.map(([r, c]) => `<li><a href="${link(prefix, hubPath(r))}">${imgTag(c.id, "card", { alt: "", sizes: "(min-width: 1120px) 350px, (min-width: 700px) 31vw, calc(50vw - 24px)" })}<span class="place-name">${esc(r.name)}</span><span class="place-city">${esc(c.place)}</span></a></li>`).join("")}</ul>`;
}

function whereSending(prefix) {
  const prio = (config.priorityRoutes || []).map((k) => { const [a, b] = k.split("-"); return [senderById[a], receiverById[b]]; }).filter(([a, b]) => a && b).slice(0, 8);
  const n = corridors.senders.length * corridors.receivers.length;
  return `<section class="block where" id="corridors"><div class="wrap">
<div class="section-head"><h2>Where are you sending?</h2><p class="lede">Pick the country to compare every service from ${esc(allSendersText)}, or jump to a busy route.</p></div>
${placeCards(prefix)}
<ul class="route-links big">${corridors.receivers.map((r) => `<li><a href="${link(prefix, hubPath(r))}">${esc(r.name)}</a></li>`).join("")}</ul>
${prio.length ? `<h3 class="route-from">Most-used routes</h3><ul class="route-links">${prio.map(([a, b]) => `<li><a href="${link(prefix, corridorPath(a, b))}">${esc(a.label)} to ${esc(b.name)}</a></li>`).join("")}</ul>` : ""}
<p><a class="btn btn-ghost" href="${link(prefix, "send-money-to/")}">All ${n} routes, with today's best</a></p>
</div></section>`;
}

// A long list of links folded under one heading: the links stay in the page for search engines and
// for anyone who opens it, but the page reads short (site-wide tidy-up, 25 Dec 2026).
function foldBox(title, sub, inner) {
  return `<details class="fold"><summary><h2>${title}</h2>${sub ? `<span class="fold-sub">${sub}</span>` : ""}</summary>${inner}</details>`;
}

function corridorGrid(prefix, opts = {}) {
  const col = (s) => {
    const amount = config.defaultAmounts[s.currency];
    const rows = corridors.receivers.map((r) => {
      const c = routeContext(s, r, prefix, amount);
      const top = c.rows.find((x) => !x.stale), lead = R.leaders(c.rows);
      return `<li><a href="${link(prefix, corridorPath(s, r))}"><span class="b-country">${esc(r.name)}</span>${top
        ? `<span class="b-amt num">${R.moneyHtml(top.gets, r.currency)}</span><span class="b-prov">${lead.length > 1 ? `${lead.length}-way tie: ${esc(lead.map((x) => x.p.name).join(", "))}` : `with ${esc(top.p.name)}`}</span>`
        : `<span class="b-amt b-wait">${c.anyQuotes ? "Being rechecked" : "No online price yet"}</span><span class="b-prov">${s.currency} to ${r.currency}</span>`}</a></li>`;
    }).join("");
    return `<div class="board-col"><h3>From ${esc(s.short)}</h3><p class="board-sub">Best result for <span class="num">${esc(R.money(amount, s.currency, 0))}</span></p><ul>${rows}</ul></div>`;
  };
  const groups = REGION_IDS.map((id) => ({ id, reg: (corridors.regions || {})[id] || {}, list: corridors.senders.filter((s) => (s.region || "west") === id) })).filter((g) => g.list.length);
  const nRoutes = corridors.senders.length * corridors.receivers.length;
  return `${opts.fold ? `<details class="fold" id="corridors"><summary><h2>Today's best on all ${nRoutes} routes</h2><span class="fold-sub">What arrives for a typical transfer on each route</span></summary>` : `<section class="block" id="corridors"><div class="wrap">
<div class="section-head"><h2>Today's best on every route</h2><p class="lede">What arrives for a typical transfer, from the service that delivers the most. Open a route to compare every service and enter your own amount.</p></div>`}
${groups.map((g) => !g.list.some((s) => corridors.receivers.some((r) => (quotes[`${s.id}-${r.id}`] || []).length)) ? `<div class="board-group" id="from-${g.id}"><h3>${esc(g.reg.heading || "")}</h3>${g.reg.guide ? `<a href="${link(prefix, g.reg.guide)}">How exchange houses, apps, banks and wallets compare</a>` : ""}</div><p class="board-soon">Rates from ${esc(joinList(g.list.map((s) => s.short)))} are being added. Until then, <a href="${link(prefix, g.reg.guide || GULF_GUIDE)}">the guide</a> explains each way of sending and what a fair deal looks like.</p>` : `${groups.length > 1 ? `<div class="board-group" id="from-${g.id}"><h3>${esc(g.reg.heading || "")}</h3>${g.reg.guide ? `<a href="${link(prefix, g.reg.guide)}">Compare exchange houses, apps, banks and wallets</a>` : ""}</div>` : ""}<div class="board${g.list.length % 3 === 0 && g.list.length > 4 ? " board-3" : ""}">${g.list.map(col).join("")}</div>`).join("")}
${opts.fold ? "</details>" : "</div></section>"}`;
}

// Seasonal campaign strip (22 Nov 2026), under the header on English pages. The site rebuilds every
// hour, so it switches on and off by itself. SEASON_DATE=YYYY-MM-DD overrides the date for tests.
//   1–24 Dec: sending money home for Christmas · 26 Dec–20 Jan: January school fees
function seasonStrip(prefix, canonical) {
  // The homepage leads with building; the seasonal money strip shows on the other English pages only.
  if (canonical === "") return "";
  const d = process.env.SEASON_DATE || new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const md = d.slice(5);
  let msg = null;
  // Up to 18 December the strip gives the send-by date; after it, the date has passed, so it says to send now.
  if (md >= "12-01" && md <= "12-18") msg = ["send-money-home-for-christmas/", "🎄 Sending money home for Christmas?", "Send by about 18 December and compare first"];
  else if (md >= "12-19" && md <= "12-24") msg = ["send-money-home-for-christmas/", "🎄 Still sending for Christmas?", "Send today and compare first"];
  else if (md >= "12-26" || md <= "01-20") msg = ["school-fees/", "🎒 Paying January school fees from abroad?", "See what to send today, fee included"];
  if (!msg || (canonical || "").startsWith(msg[0])) return "";
  return `<div class="season-strip"><div class="wrap"><a href="${link(prefix, msg[0])}"><strong>${msg[1]}</strong> <span>${msg[2]} →</span></a></div></div>\n`;
}

// Thin-page guard (AdSense "low value content", Dec 2026): a generated page whose main text is
// shorter than THIN_MIN words is served "noindex, follow" and left out of both sitemaps, so search
// engines and ad reviewers see only pages with real content. Trust, utility and section hub pages are
// exempt. Promo-code pages (deals/) are short-lived offer lists, so they are always kept out.
const THIN_MIN = 150;
const THIN_EXEMPT = new Set(["", "about/", "contact/", "privacy/", "terms/", "cookies/", "accessibility/", "disclosure/", "methodology/", "advertise/", "follow/", "search/", "sitemap/", "quote-check/", "embed/",
  "guides/", "reports/", "for-communities/", "downloads/building-from-abroad-checklist/",
  "fr/", "sw/", "ar/", "fr/cost-to-build/", "sw/cost-to-build/", "ar/cost-to-build/",
  "fr/send-money-to/", "ar/send-money-to/"]);
// Section fronts (tools, bank codes, school fees, receive money, buying land, mortgages) are no longer
// exempt: they are judged by the same 150-word rule as any other page (AdSense review, December 2026).
const thinPages = new Set();

// Converted-price guard (AdSense review, December 2026). For each country, the share of the standard
// 3-bedroom bungalow total that comes from prices listed in that country, the share borrowed from another
// country's figure and converted at the mid-market rate, and the rest (our own guide figures).
function houseShare(id) {
  const est = BC.estimate(buildCosts, id, 110, 1, midmarket.rates || {});
  if (!est || !(est.total > 0)) return null;
  let tot = 0, listed = 0, borrowed = 0;
  for (const l of est.lines) {
    if (!(l.cost > 0)) continue;
    tot += l.cost;
    if (l.quoted) listed += l.cost;
    else if (/scaled from the/.test(l.source || "")) borrowed += l.cost;
  }
  if (!tot) return null;
  return { listed: Math.round(100 * listed / tot), borrowed: Math.round(100 * borrowed / tot), guide: Math.max(0, 100 - Math.round(100 * listed / tot) - Math.round(100 * borrowed / tot)) };
}
// Countries where less than half of that total is listed locally: their house pages say so at the top and
// stay out of search results and the sitemap until local prices are found.
const HOUSE_CONVERTED = new Set(Object.keys(buildCosts.countries).filter((id) => { const sh = houseShare(id); return !sh || sh.listed < 50; }));
function convertedNote(id) {
  if (!HOUSE_CONVERTED.has(id)) return "";
  const sh = houseShare(id), name = buildCosts.countries[id].name;
  if (!sh) return "";
  return `<p class="note"><strong>Most of this ${esc(name)} total is not from ${esc(name)} prices yet.</strong> Only about ${sh.listed}% of the standard 3-bedroom total comes from prices we found listed in ${esc(name)}. About ${sh.borrowed}% uses another country's prices converted at the mid-market rate${sh.guide ? `, and about ${sh.guide}% is our own guide figure` : ""}. Treat it as a rough guide and get local quotes before you send money.</p>`;
}

// Template guard (AdSense review, December 2026). These page families repeat one layout with only a name
// or a number changed, so they stay readable and linked but are served "noindex, follow" and left out of
// both sitemaps until each page has writing of its own. Google calls mass pages like these scaled content.
const TEMPLATE_FAMILIES = [
  /^questions\//,                                                   // one answer template per question
  /^school-fees\/[^/]+\/$/,                                         // school-fee country pages (the hub stays)
  /^cost-to-build\/[^/]+\/(?:[^/]+\/)?[24]-bedroom\/$/,             // 2- and 4-bedroom copies of the 3-bedroom page
  /^cost-to-build\/[^/]+\/(?:price-of-[^/]+|mason-day-rate)\/$/,   // one-material pages per country (cross-country pages stay)
  /^fr\//,                                                          // French copies of English route, rate and house pages
  /^guides\/best-way-to-send-money\//                               // monthly route guides: one template, about 87% the same wording
];
// Pages that already bring visitors from Google stay in search even inside a hidden family
// (Search Console, 11 Nov to 16 Dec 2026: each had clicks, or carries the clicked page's traffic).
// The converted-price note still shows on the Zambia and Côte d'Ivoire pages.
const SEARCH_KEEP = new Set([
  "cost-to-build/zambia/", "cost-to-build/zambia/3-bedroom/", // 2 clicks, 102 impressions
  "cost-to-build/ivorycoast/",                                // 1 click
  "cost-to-build/nigeria/price-of-blocks/",                   // 1 click; Nigeria lists its own prices
  "fr/", "sw/", "ar/",
  "fr/cost-to-build/", "sw/cost-to-build/", "ar/cost-to-build/",
  "fr/send-money-to/", "ar/send-money-to/",
  "sw/tuma-pesa/kenya/", "sw/tuma-pesa/tanzania/", "sw/tuma-pesa/uganda/"
]);
const hiddenPages = new Set();
function hiddenFamily(rel) {
  rel = String(rel || "");
  if (SEARCH_KEEP.has(rel)) return false;
  if (/^(fr|sw|ar)\/?$/.test(rel) || /^(fr|sw|ar)\/cost-to-build\/(?:[^/]+\/)?$/.test(rel) || /^(fr|ar)\/send-money-to\/(?:[^/]+\/)?$/.test(rel) || /^sw\/tuma-pesa\/[^/]+\/$/.test(rel)) {
    const m = rel.match(/cost-to-build\/([^/]+)\//);
    return !!(m && HOUSE_CONVERTED.has(m[1]));
  }
  if (TEMPLATE_FAMILIES.some((re) => re.test(rel))) return true;
  const m = rel.match(/^(?:fr\/)?cost-to-build\/([^/]+)\//);
  return !!(m && HOUSE_CONVERTED.has(m[1]));
}
// Author pages for a named person (with credentials) stay in search; other author pages are lists only.
const PERSON_AUTHOR_PAGES = new Set();
function mainWords(html) {
  const t = String(html || "").replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, " ").replace(/<nav[^>]*class="crumbs"[\s\S]*?<\/nav>/g, " ").replace(/<[^>]+>/g, " ");
  return (t.match(/[A-Za-zÀ-ÿ\u0600-\u06FF]{2,}/g) || []).length;
}
function page({ prefix, title, description, canonical, body, jsonld, noindex, init, bodyOnly, og, ogType, buildPage, lang = "en", alternates = [], rank = true, extraCss = [], extraJs = "", bodyClass = "" }) {
  if (!noindex && canonical != null && !bodyOnly && !THIN_EXEMPT.has(canonical) && !buildPage && (String(canonical).startsWith("deals/") || (String(canonical).startsWith("guides/author/") && !PERSON_AUTHOR_PAGES.has(canonical)) || mainWords(body) < THIN_MIN)) {
    noindex = "follow";
    thinPages.add(canonical);
  }
  if (!noindex && canonical != null && !bodyOnly && hiddenFamily(canonical)) {
    noindex = "follow";
    hiddenPages.add(canonical);
  }
  // Point hreflang only at pages that are in search; a set with no other language left is dropped.
  alternates = alternates.filter((a) => !hiddenFamily(String(a.href || "").replace(site + "/", "")));
  if (!alternates.some((a) => a.lang !== "en" && a.lang !== "x-default")) alternates = [];
  if (alternates.length && canonical) sitemapAlts[canonical] = alternates;
  const sf = {
    root: prefix, siteUrl: site, disclosureHref: link(prefix, "disclosure/"),
    routeUrl: link(prefix, "send-money/{from}-to-{to}/"),
    config: { quickAmounts: STEP_AMOUNTS, amountPages: PRUNE.amountPages ? {} : AMOUNT_PAGES, defaultAmounts: config.defaultAmounts, staleAfterHours: staleH, hideAfterHours: hideH, preferAutoAfterHours: config.preferAutoAfterHours, handLockHours: config.handLockHours, regionalAverageCost: config.regionalAverageCost,
      trackClicks: !!config.trackClicks && !DEMO, reportsEnabled: !!config.reportsEnabled && !DEMO, demo: DEMO,
      ga4: config.ga4MeasurementId || "", gtm: config.gtmContainerId || "", clarity: config.clarityProjectId || "",
      impactSrc: config.impactSrc || "", adsenseClient: config.adsenseClient || "",
      // Travelpayouts Drive runs only on the flying-home pages, never near the transfer rankings.
      driveSrc: !DEMO && String(canonical || "").startsWith("flying-home/") ? (config.travelpayoutsDriveSrc || "") : "",
      translateLanguages: config.translateLanguages || "en,fr,ar,sw,pt,ha,yo,am,so",
      newsletter: config.newsletterFormAction || "" },
    ...(init || {})
  };
  const translate = `<script>(function(){var b=document.getElementById("sf-lang"),box=document.getElementById("sf-lang-box"),loaded=false;if(!b)return;
function load(){if(loaded)return;loaded=true;window.sfTranslateInit=function(){new google.translate.TranslateElement({pageLanguage:"${["fr", "sw", "ar"].includes(lang) ? lang : "en"}",autoDisplay:false},"google_translate_element");};var s=document.createElement("script");s.src="https://translate.google.com/translate_a/element.js?cb=sfTranslateInit";s.async=true;document.head.appendChild(s);}
b.addEventListener("click",function(){var open=box.hidden;box.hidden=!open;b.setAttribute("aria-expanded",String(open));if(open)load();});
var m=document.cookie.match(/googtrans=.en.([a-zA-Z-]+)/);if(m&&m[1]!=="en")load();})();</script>`;
  const scripts = translate + adBoot() + `<script>window.SF=${JSON.stringify(sf)};</script>` +
    (rank ? `<script src="${prefix}assets/rank.js?v=${V.rank}" defer></script>` : "") +
    `<script src="${prefix}assets/app.js?v=${V.app}" defer></script>` +
    (buildPage ? `<script src="${prefix}assets/build-cost.js?v=${V.build}" defer></script>` : "") +
    (extraJs ? `<script src="${prefix}assets/${extraJs}?v=${V[extraJs === "quote-check.js" ? "qcjs" : extraJs.replace(".js", "")] || ""}" defer></script>` : "") +
    (PREVIEW || DEMO ? "" : `<script>if("serviceWorker" in navigator&&location.protocol==="https:")addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})});addEventListener("beforeinstallprompt",function(e){e.preventDefault();var b=document.getElementById("sf-install");if(!b)return;b.hidden=false;b.onclick=function(){b.hidden=true;e.prompt();};});</script>`);
  const headStr = head({ title, description, canonical, prefix, jsonld, noindex, og, ogType, alternates, extraCss });
  const skip = lang === "fr" ? "Aller au contenu" : lang === "sw" ? "Ruka hadi maudhui" : lang === "ar" ? "تخطَّ إلى المحتوى" : "Skip to content";
  const bodyStr = `<a class="skip" href="#content">${skip}</a>\n${header(prefix, lang, alternates)}\n${["fr", "sw", "ar"].includes(lang) || noindex ? "" : seasonStrip(prefix, canonical)}<main id="content" tabindex="-1">${body}</main>\n${footer(prefix, lang)}\n${scripts}`;
  if (bodyOnly) return `${headStr}\n${bodyStr}`;
  return `<!doctype html>\n<html lang="${["fr", "sw", "ar"].includes(lang) ? lang : "en"}"${lang === "ar" ? ' dir="rtl"' : ""}>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${headStr}\n</head>\n<body${bodyClass ? ` class="${esc(bodyClass)}"` : ""}>\n${bodyStr}\n</body>\n</html>\n`;
}

function write(rel, content) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f);
    const d = path.join(dst, f);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// ---------- asset versions ----------
// Each page asks for style.css?v=<hash> etc., so browsers fetch new files as soon as they change.
import crypto from "node:crypto";
// The hash is taken from the file as shipped (minified), so a ?v= always names the exact bytes served.
const ASSET_FILES = ["style.css", "app.js", "rank.js", "fonts.css", "build-cost.js", "quote-check.css", "quote-check.js", "quote-check-report.js", "quote-tool.js"];
const shippedAsset = (f) => { const src = fs.readFileSync(path.join(ROOT, "src", f), "utf8"); return f.endsWith(".css") ? minifyCss(src) : MINIFIED_JS.has(f) ? minifyJs(src, f) : src; };
const ASSET_TEXT = Object.fromEntries(ASSET_FILES.map((f) => [f, shippedAsset(f)]));
const ver = (f) => crypto.createHash("sha256").update(ASSET_TEXT[f]).digest("hex").slice(0, 10);
// fonts.css is tiny: inline it so it doesn't block the first paint (the file stays for /admin).
const FONTS_INLINE = fs.readFileSync(path.join(ROOT, "src/fonts.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "");
const V = { css: ver("style.css"), app: ver("app.js"), rank: ver("rank.js"), fonts: ver("fonts.css"), build: ver("build-cost.js"), qccss: ver("quote-check.css"), qcjs: ver("quote-check.js"), qcreport: ver("quote-check-report.js"), "quote-tool": ver("quote-tool.js") };
const sitemapAlts = {};

// ---------- SEO helpers ----------
const joinList = (a) => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a.join("");
const CURNAME = { GBP: "British pounds", USD: "US dollars", CAD: "Canadian dollars", AUD: "Australian dollars", AED: "UAE dirhams", SAR: "Saudi riyals", QAR: "Qatari riyals", KWD: "Kuwaiti dinars", BHD: "Bahraini dinars", OMR: "Omani rials", EUR: "euros", EGP: "Egyptian pounds", MAD: "Moroccan dirhams", XOF: "West African CFA francs", XAF: "Central African CFA francs", ETB: "Ethiopian birr", ZAR: "South African rand", TZS: "Tanzanian shillings", RWF: "Rwandan francs", KES: "Kenyan shillings", NGN: "Nigerian naira", GHS: "Ghanaian cedis", UGX: "Ugandan shillings", ZMW: "Zambian kwacha" };
const STEP_AMOUNTS = { GBP: [100, 250, 500, 1000], EUR: [100, 300, 500, 1000], USD: [100, 300, 500, 1000], CAD: [200, 400, 1000, 2000], AUD: [200, 450, 1000, 2000],
  AED: [500, 1000, 2000, 5000], SAR: [500, 1000, 2000, 5000], QAR: [500, 1000, 2000, 5000], KWD: [50, 100, 200, 500], BHD: [50, 100, 200, 500], OMR: [50, 100, 200, 500] };
// Amount-specific landing pages: /send-money/<route>/<amount>/. Only the five main sending currencies
// have a defined list; the values are the ones people search for.
const AMOUNT_PAGES = { GBP: [100, 200, 250, 500, 1000, 2000], USD: [100, 200, 300, 500, 1000, 2000], CAD: [100, 250, 500, 1000, 2000], AUD: [100, 250, 500, 1000, 2000], EUR: [100, 250, 500, 1000, 2000] };
const CUR_SYM = { GBP: "£", USD: "$", EUR: "€", CAD: "C$", AUD: "A$" };
const amountLabel = (a, cur) => (CUR_SYM[cur] || (cur + " ")) + a;
const amountPath = (s, r, a) => `${corridorPath(s, r)}${a}/`;
// Lower is faster. The feed's speed strings are "Minutes", "Same day", "1–2 days", "2 days", or blank.
const speedRank = (sp) => { const t = String(sp || "").toLowerCase(); if (/minute|instant|second|now/.test(t)) return 0; if (/same day|today|within 24|hour/.test(t)) return 1; if (/1.{0,3}2/.test(t)) return 2; if (/2.{0,3}3/.test(t)) return 3; if (/day/.test(t)) return 4; return 9; };
const REGION_IDS = ["west", "gulf"];
const GULF_GUIDE = ((corridors.regions || {}).gulf || {}).guide || "send-money-from-the-gulf/";
const gulfSenders = corridors.senders.filter((x) => x.region === "gulf");
const gulfQuoted = gulfSenders.some((s) => corridors.receivers.some((r) => (quotes[`${s.id}-${r.id}`] || []).length));
const allSendersText = joinList(corridors.senders.filter((x) => x.region !== "gulf").map((x) => x.label)) + (gulfQuoted ? " and the Gulf" : "");
const regulatorText = (list) => joinList([...new Set(list.map((x) => REGULATOR[x.id]).filter(Boolean))]);
const REGULATOR = { uk: "the FCA (UK)", us: "FinCEN (US)", canada: "FINTRAC (Canada)", australia: "AUSTRAC (Australia)", europe: "your country's financial regulator (for example ACPR in France, BaFin in Germany, Banca d'Italia or Banco de España)", uae: "the Central Bank of the UAE", saudi: "the Saudi Central Bank (SAMA)", qatar: "Qatar Central Bank", kuwait: "the Central Bank of Kuwait", bahrain: "the Central Bank of Bahrain", oman: "the Central Bank of Oman" };
const dateLong = new Date(quotesFile.updatedAt || NOW).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const hubPath = (r) => `send-money-to/${r.id}/`;
const provPath = (p) => `providers/${p.id}/`;
const networks = (r) => (r.payout.mobile || "").replace(/^Wallets such as /, "").split(/,| and /).map((x) => x.trim()).filter(Boolean);
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const providersWithQuotes = () => Object.values(providers).filter((p) => Object.values(quotes).some((list) => (list || []).some((q) => q.provider === p.id)));
const crumbs = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, rel], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${site}/${rel}` })) });
const crumbNav = (prefix, items) => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map(([name, rel], i) => i === items.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${link(prefix, rel)}">${esc(name)}</a></li>`).join("")}</ol></nav>`;
const faqBlock = (faqs) => `<div class="faq">${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>`;
const faqLd = (faqs) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const howToLd = (name, description, steps) => ({
  "@context": "https://schema.org", "@type": "HowTo", name, description,
  step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.name, text: s.text }))
});
const appLd = (name, url, description) => ({
  "@context": "https://schema.org", "@type": "SoftwareApplication", name, url, description,
  applicationCategory: "FinanceApplication", operatingSystem: "Web", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }
});
function adSlot(name, sticky) {
  const id = config.adsenseSlots && config.adsenseSlots[name];
  if (!config.adsenseClient || !id || DEMO) return "";
  return `<aside class="ad-slot${sticky ? " is-sticky" : ""}" aria-label="Advertisement"><span class="ad-label">Advertisement</span><ins class="adsbygoogle" style="display:block;min-height:${sticky ? "90px" : "250px"}" data-ad-client="${esc(config.adsenseClient)}" data-ad-slot="${esc(id)}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>`;
}
function insertContentAds(html) {
  let out = html;
  const top = adSlot("afterIntro");
  const mid = adSlot("midPage");
  const foot = adSlot("sticky", true);
  if (top) {
    const at = out.indexOf("</p>");
    out = at >= 0 ? out.slice(0, at + 4) + top + out.slice(at + 4) : out + top;
  }
  if (mid) {
    const first = out.indexOf("</h2>");
    const second = first >= 0 ? out.indexOf("</h2>", first + 5) : -1;
    out = second >= 0 ? out.slice(0, second + 5) + mid + out.slice(second + 5) : out + mid;
  }
  return out + foot + adManagerHtml();
}
function adManagerHtml() {
  const net = config.adManagerNetwork;
  const slot = config.adManagerSlot;
  if (!net || !slot || DEMO) return "";
  const id = "sf-gam";
  return `<aside class="ad-slot" aria-label="Advertisement"><span class="ad-label">Advertisement</span><div id="${id}"></div></aside>
<script async src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>
<script>window.googletag=window.googletag||{cmd:[]};googletag.cmd.push(function(){googletag.defineSlot(${JSON.stringify("/" + String(net).replace(/^\//, "") + "/" + String(slot).replace(/^\//, ""))},[[300,250],[336,280],"fluid"],${JSON.stringify(id)}).addService(googletag.pubads());googletag.enableServices();googletag.display(${JSON.stringify(id)});});</script>`;
}
function adBoot() {
  if (!config.adsenseClient || DEMO) return "";
  return `<script>(function(){var done=false;function start(){if(done||!document.querySelector(".ad-slot ins"))return;done=true;document.querySelectorAll(".ad-slot ins").forEach(function(){(window.adsbygoogle=window.adsbygoogle||[]).push({})})}addEventListener("scroll",start,{once:true,passive:true});addEventListener("pointerdown",start,{once:true});addEventListener("load",function(){setTimeout(start,5000)});})();</script>`;
}

// Practical tips per receiving country, plus general ones for every route.
const TIPS = {
  kenya: ["M-Pesa limits: KES 250,000 per transaction and KES 500,000 per day, with a wallet balance cap of KES 500,000. For more, send to a bank account or split it over several days.", "Enter the recipient's number in +254 format and check the registered name the provider shows before you confirm."],
  nigeria: ["Most transfers go to a bank account: you need the 10-digit account number and the bank's name. The provider shows the account holder's name before you pay; check it matches.", "Wallets such as OPay and PalmPay have limits that depend on how fully the recipient's account is verified."],
  ghana: ["Mobile money wallets (MTN MoMo, Telecel Cash, AT Money) must be registered to the recipient; their verification level sets how much they can receive.", "Check the registered name the provider shows before you confirm."],
  uganda: ["MTN Mobile Money and Airtel Money wallets have daily and balance limits set by how fully the account is registered. For large amounts, send to a bank account.", "Enter the number in +256 format and check the registered name before you confirm."],
  zambia: ["MTN, Airtel and Zamtel wallets have limits that depend on registration level; banks suit larger amounts.", "Check the registered name the provider shows before you confirm."],
  egypt: ["Banks and wallets such as Vodafone Cash need the recipient's name exactly as on their national ID.", "Egypt has had official and parallel exchange rates; only use licensed services, which pay at the official rate."],
  morocco: ["Cash pickup at Wafacash, Cash Plus and the post office is very common; the recipient needs their national ID card (CIN).", "For bank deposits you need the 24-digit RIB account number."],
  senegal: ["Wave and Orange Money are the most used wallets; check the number is registered in the recipient's name.", "Money arrives in West African CFA francs, which are pegged to the euro, so the rate from Europe barely moves."],
  ivorycoast: ["Wave, Orange Money and MTN MoMo are the main wallets; wallet limits depend on how fully the account is registered.", "The CFA franc is pegged to the euro, so services compete on fees and margins rather than market moves."],
  mali: ["Orange Money is the most widespread wallet; cash pickup remains common outside Bamako.", "The CFA franc is pegged to the euro."],
  cameroon: ["MTN MoMo and Orange Money are the main wallets; enter the number in +237 format.", "Money arrives in Central African CFA francs, pegged to the euro."],
  ethiopia: ["Ethiopia moved to a market exchange rate in 2024; compare carefully, as rates can differ a lot between services.", "telebirr and bank accounts are the most common ways to receive."],
  southafrica: ["Most transfers go to bank accounts; some services also pay out at retailers like Shoprite.", "Large or repeated transfers may need the recipient to explain the source of funds to their bank."],
  tanzania: ["M-Pesa, Tigo Pesa and Airtel Money wallets have limits set by registration level; enter the number in +255 format.", "Check the registered name the provider shows before you confirm."],
  drc: ["Most services pay out in US dollars, by mobile money or cash pickup.", "For cash pickup, the name must match the recipient's ID exactly."],
  rwanda: ["MTN MoMo and Airtel Money are the main wallets; enter the number in +250 format.", "Check the registered name the provider shows before you confirm."],
  zimbabwe: ["Money arrives in US dollars, by cash pickup or mobile wallet such as EcoCash, depending on the service.", "For cash pickup, the name must match the recipient's ID exactly."]
};
const TIPS_ALL = [
  "Once mobile money or a bank deposit is paid out, it usually can't be reversed. Double-check the number or account first.",
  "Pay by bank transfer or debit card where you can. Card issuers can treat credit-card payments as cash advances, with extra fees and interest.",
  "Your first transfer may take longer while the provider checks your ID. Large amounts can need proof of where the money came from.",
  "Bank deposits sent at weekends or on public holidays may wait until the next working day; mobile money usually arrives any day.",
  "Never send money to someone you've only met online, or because someone urgently asks you to. Genuine providers never ask you to move money to 'protect' it."
];

// Tips that depend on where the money is sent from.
const TIPS_FROM = {
  west: ["Sending money to family is generally not taxed for the sender in the UK, US, Europe, Canada or Australia, though very large gifts can have reporting rules. Check with a tax adviser if unsure."],
  gulf: [
    "Gulf states do not tax money you send home, but VAT is added to the transfer fee in some: 5% in the UAE and Oman, 10% in Bahrain and 15% in Saudi Arabia. Fees shown here include it.",
    "Use only a service licensed by the country's central bank. Informal hawala agents are cheap until something goes wrong: there is no receipt, no refund and, in the UAE and elsewhere, operating unregistered is a crime.",
    "Gulf currencies are pegged to the US dollar, so day-to-day moves in your rate come from the African currency, not the dirham, riyal or dinar."
  ]
};
const tipsFor = (s, r) => [...(TIPS[r.id] || []), ...(TIPS_FROM[s.region || "west"] || []), ...TIPS_ALL];

// Daily history chart: mid-market rate (line) and the best rate a service gave (dots), server-drawn SVG.
function histSvg(ctx, days) {
  const all = ctx.hist.filter((h) => h.mid || h.best);
  const pts = days ? all.slice(-days) : all;
  const effective = (h) => (h.best && h.amount ? h.best / h.amount : null);
  if (!pts.length) return `<p class="note">No checks in the last ${days} days yet.</p>`;
  const vals = pts.flatMap((h) => [h.mid, effective(h)]).filter(Boolean);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.15 || hi * 0.002;
  const fmtD = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  // Drawn twice: wide for laptops, narrow for phones, so labels stay readable at both sizes.
  const draw = (W, H, cls) => {
    const L = 8, Rr = 8, T = 14, B = 28;
    const x = (i) => L + (pts.length === 1 ? (W - L - Rr) / 2 : (i * (W - L - Rr)) / (pts.length - 1));
    const y = (v) => T + (H - T - B) * (1 - (v - (lo - pad)) / (hi - lo + 2 * pad));
    const line = pts.map((h, i) => (h.mid ? `${i && pts[i - 1].mid ? "L" : "M"}${x(i).toFixed(1)} ${y(h.mid).toFixed(1)}` : "")).join(" ");
    return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily ${ctx.s.currency} to ${ctx.r.currency} rates since ${fmtD(pts[0].d)}">
<line x1="${L}" x2="${W - Rr}" y1="${H - B}" y2="${H - B}" class="axis"/>
<path d="${line}" class="mid-line"/>${pts.map((h, i) => (h.mid ? `<circle cx="${x(i).toFixed(1)}" cy="${y(h.mid).toFixed(1)}" r="2.5" class="mid-dot"><title>${h.d}: mid-market ${R.rateStr(h.mid)}</title></circle>` : "")).join("")}
<g class="best-dot">${pts.map((h, i) => (effective(h) ? `<circle cx="${x(i).toFixed(1)}" cy="${y(effective(h)).toFixed(1)}" r="4"><title>${h.d}: best ${R.rateStr(effective(h))}</title></circle>` : "")).join("")}</g>
<text x="${L}" y="${H - 8}" class="lbl">${fmtD(pts[0].d)}</text><text x="${W - Rr}" y="${H - 8}" class="lbl" text-anchor="end">${fmtD(pts[pts.length - 1].d)}</text>
<text x="${W - Rr}" y="${T + 2}" class="lbl" text-anchor="end">${R.rateStr(hi)}</text><text x="${W - Rr}" y="${H - B - 4}" class="lbl" text-anchor="end">${R.rateStr(lo)}</text>
</svg>`;
  };
  return `<figure class="hchart">${draw(960, 210, "hc-wide")}${draw(380, 200, "hc-narrow")}
<figcaption><span class="key mid">Mid-market rate</span>${pts.some((h) => h.best) ? `<span class="key best">Best rate a service gave, for ${esc(plain(R.money(ctx.amount, ctx.s.currency, 0)))}</span>` : `<span class="key-note">No service price has been recorded on this route yet.</span>`}${pts.length < 7 ? `<span class="key-note">History began ${fmtD(pts[0].d)}; one point is added after each daily check.</span>` : ""}</figcaption></figure>`;
}

function histChart(ctx) {
  const all = ctx.hist.filter((h) => h.mid || h.best);
  if (!all.length) return `<p class="note">History starts with the next rate check.</p>`;
  const windows = [7, 30, 90];
  const tabs = windows.map((d, i) => `<button type="button" class="hr-tab${i === 1 ? " is-on" : ""}" data-days="${d}" aria-pressed="${i === 1}">${d} days</button>`).join("");
  const panels = windows.map((d, i) => `<div class="hr-panel" data-days="${d}"${i === 1 ? "" : " hidden"}>${histSvg(ctx, d)}</div>`).join("");
  return `<div class="hist-range" data-hr>
<div class="hr-tabs" role="group" aria-label="Rate history range">${tabs}</div>
${panels}
</div>
<script>(function(){var r=document.querySelector('[data-hr]');if(!r)return;var t=r.querySelectorAll('.hr-tab'),p=r.querySelectorAll('.hr-panel');function s(d){for(var i=0;i<t.length;i++){t[i].classList.toggle('is-on',t[i].getAttribute('data-days')===d);t[i].setAttribute('aria-pressed',String(t[i].getAttribute('data-days')===d));p[i].hidden=p[i].getAttribute('data-days')!==d;}}for(var j=0;j<t.length;j++)t[j].addEventListener('click',function(){s(this.getAttribute('data-days'));});})();</script>`;
}

// Rate alert sign-up for one route.
// A short paragraph about one route, written only from data: the receiving country's payout options
// (data/corridors.json), the services checked and which of them pay to mobile money or cash, the
// cheapest fresh quote and its cost against the mid-market rate, and the sending country's regulator.
// Sentence shapes rotate by route so the 85 pages don't read alike.
// Priority routes (AdSense review, December 2026): what SendFair's own daily checks recorded on this
// route, in figures that differ from route to route. Only days checked at today's typical amount count.
function routeHistoryNote(ctx) {
  const { s, r } = ctx;
  const days = Object.keys(history.days || {}).sort().map((d) => [d, (history.days[d] || {})[ctx.key]]).filter(([, v]) => v && v.mid > 0);
  if (days.length < 7) return "";
  const amount = days[days.length - 1][1].amount;
  const same = days.filter(([, v]) => v.amount === amount && v.best > 0);
  if (same.length < 7) return "";
  const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const first = days[0], last = days[days.length - 1];
  const mids = days.map(([, v]) => v.mid);
  const lo = same.reduce((a, b) => (b[1].best < a[1].best ? b : a)), hi = same.reduce((a, b) => (b[1].best > a[1].best ? b : a));
  let changes = 0;
  for (let i = 1; i < same.length; i++) if (same[i][1].by.join() !== same[i - 1][1].by.join()) changes++;
  const tops = [...new Set(same.flatMap(([, v]) => v.by))].map((id) => (providers[id] || { name: id }).name);
  const move = (last[1].mid / first[1].mid - 1) * 100;
  const amt = plain(R.money(amount, s.currency, 0));
  const rateTxt = s.currency === r.currency ? "" : `The mid-market rate moved between ${esc(String(Math.min(...mids)))} and ${esc(String(Math.max(...mids)))} ${esc(r.currency)} per ${esc(s.currency)}, and ended ${Math.abs(move) < 0.05 ? "about where it started" : `${Math.abs(move).toFixed(1)}% ${move > 0 ? "higher" : "lower"} than it started`}. `;
  return `<h3>What our own checks recorded</h3><p>We checked ${esc(s.label)} to ${esc(r.name)} on ${days.length} days between ${day(first[0])} and ${day(last[0])}. ${rateTxt}For ${esc(amt)}, the most that arrived ranged from ${esc(plain(R.money(lo[1].best, r.currency)))} on ${day(lo[0])} to ${esc(plain(R.money(hi[1].best, r.currency)))} on ${day(hi[0])}, a gap of ${esc(plain(R.money(hi[1].best - lo[1].best, r.currency, 0)))} for the same ${esc(amt)}. ${tops.length === 1 ? `${esc(tops[0])} delivered the most on every one of those days.` : `The top place changed hands ${changes} time${changes === 1 ? "" : "s"} between ${esc(joinList(tops))}.`}</p>`;
}
// Hand-written notes from data/route-notes.json, shown only where a note exists.
function routeNotesBlock(key) {
  const n = routeNotes[key];
  if (!n || !Array.isArray(n.paragraphs) || !n.paragraphs.length) return "";
  return `<h2>Notes on this route</h2>${n.paragraphs.map((t) => `<p>${esc(t)}</p>`).join("")}${n.checked ? `<p class="note">Last checked ${esc(n.checked)}.</p>` : ""}`;
}

function routeAbout(ctx) {
  const { s, r } = ctx;
  const pick = (list, salt) => { let h = 0; for (const ch of ctx.key + salt) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return list[h % list.length]; };
  const fresh = ctx.rows.filter((x) => !x.stale);
  const top = fresh[0];
  const lead = R.leaders(ctx.rows);
  const n = new Set(ctx.rows.map((x) => x.p.id)).size, nf = new Set(fresh.map((x) => x.p.id)).size;
  const by = (m) => [...new Set(fresh.filter((x) => (x.q.payout || []).includes(m)).map((x) => x.p.name))];
  const mob = by("mobile"), cash = by("cash");
  const sCur = CURNAME[s.currency] || s.currency, rCur = CURNAME[r.currency] || r.currency;
  const amt = plain(R.money(ctx.amount, s.currency, 0));
  // Payout options, with the corridor's own detail only where it says more than the generic wording.
  const cashTxt = r.payout.cash && !/^Collect at agent locations$/i.test(r.payout.cash) ? ` (${r.payout.cash.replace(/^Collect at /, "at ")})` : "";
  const ways = [
    r.payout.mobile ? `mobile money (${r.payout.mobile.replace(/^Wallets such as /, "")})` : "",
    r.payout.bank ? "bank deposit" : "",
    r.payout.cash ? `cash pickup${cashTxt}` : ""
  ].filter(Boolean);
  const out = [];
  out.push(s.currency === r.currency
    ? pick([`From ${s.short} you pay in ${sCur} and ${r.name} receives ${rCur} too, so nothing is converted.`,
      `There is no currency conversion here: you pay ${sCur} in ${s.short} and ${r.name} receives ${rCur}.`], "cur")
    : pick([`From ${s.short} you pay in ${sCur} and your family in ${r.name} receives ${rCur}.`,
      `Senders in ${s.short} pay in ${sCur}; the money lands in ${r.name} as ${rCur}.`,
      `On this route ${sCur} from ${s.short} become ${rCur} in ${r.name}.`], "cur"));
  if (r.note) out.push(r.note);
  out.push(pick([`Ways to receive: ${joinList(ways)}.`, `${r.name} can receive by ${joinList(ways)}.`], "ways"));
  if (!n) out.push(`No service publishes an online price for this route yet, so nothing is ranked.`);
  else if (!nf) out.push(`We track ${n} service${n === 1 ? "" : "s"} here, but none has a quote from the last ${staleH} hours, so nothing ranks first until they are rechecked.`);
  else {
    const count = nf === n
      ? (n === 1 ? `${top.p.name} is the one service we track here` : pick([`All ${n} services we track here have a quote under ${staleH} hours old`, `We track ${n} services here, all with a fresh quote`], "count"))
      : pick([`${nf} of the ${n} services we track here have a quote under ${staleH} hours old`, `We track ${n} services here and ${nf} have a fresh quote`], "count");
    const bits = [];
    const one = n === 1 && nf === 1;
    const mobOn = r.payout.mobile && mob.length, cashOn = r.payout.cash && cash.length;
    if (mobOn && cashOn && mob.join() === cash.join()) bits.push(`${one ? "it" : joinList(mob)} ${mob.length === 1 ? "pays to mobile money and offers" : "pay to mobile money and offer"} cash pickup`);
    else {
      if (mobOn) bits.push(`${one ? "it" : joinList(mob)} ${mob.length === 1 ? "pays" : "pay"} to mobile money`);
      if (cashOn) bits.push(`${one ? "it" : joinList(cash)} ${cash.length === 1 ? "offers" : "offer"} cash pickup`);
    }
    const missing = [r.payout.mobile && !mob.length ? "mobile money" : "", r.payout.cash && !cash.length ? "cash pickup" : ""].filter(Boolean);
    if (missing.length) bits.push(`${one ? "its quote doesn't list" : "none of the fresh quotes lists"} ${missing.join(" or ")}`);
    out.push(`${count}${bits.length ? "; " + joinList(bits) : ""}.`);
    const mid = s.currency === r.currency ? 1 : ctx.mid || 0;
    const cost = mid ? 1 - top.gets / (ctx.amount * mid) : null;
    const costTxt = cost == null ? "" : cost < 0 ? ", slightly more than the mid-market rate gives, usually a sign of a promotional rate" : `, ${(cost * 100).toFixed(1)}% less than ${s.currency === r.currency ? "you pay" : "the mid-market rate gives"}`;
    const who = lead.length > 1 ? `${R.names(lead)} tie for the most` : `${top.p.name} delivers the most`;
    out.push(pick([`For ${amt}, ${who}: ${plain(R.money(top.gets, r.currency))}${costTxt}.`,
      `On the latest check ${who} for ${amt}, with ${plain(R.money(top.gets, r.currency))} arriving${costTxt}.`], "top"));
  }
  const reg = s.region === "gulf" || s.id !== "europe" ? REGULATOR[s.id] : "your country's financial regulator";
  if (reg) out.push(pick([`Before a first transfer, look the service up with ${reg}.`, `Check a service with ${reg} before a first transfer.`], "reg"));
  return `<p class="route-about" id="sf-route-about">${esc(out.join(" "))}</p>`;
}

// Head-to-head pairs and exchange-rate pairs (used by the home page, footer and their own pages).
const vsPath = (a, b) => `compare/${a.id}-vs-${b.id}/`;
const vsPairs = () => {
  const ps = providersWithQuotes(), out = [];
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const shared = Object.keys(quotes).filter((k) => (quotes[k] || []).some((q) => q.provider === ps[i].id) && (quotes[k] || []).some((q) => q.provider === ps[j].id));
    if (shared.length) out.push([ps[i], ps[j]]);
  }
  return out;
};
const vsRoutePath = (a, b, s, r) => `compare/${a.id}-vs-${b.id}/${slug(s, r)}/`;
const vsList = vsPairs();
// The route's typical amount plus two other common amounts, for the "who wins by amount" table.
const cmpAmounts = (s) => { const base = config.defaultAmounts[s.currency]; return [base, ...(STEP_AMOUNTS[s.currency] || []).filter((a) => a !== base).slice(0, 2)]; };
const ratePairs = [];
for (const s of corridors.senders) for (const r of corridors.receivers) if (s.currency !== r.currency && !ratePairs.some((x) => x.s.currency === s.currency && x.r.currency === r.currency)) ratePairs.push({ s, r });
const ratePath = (s, r) => `rates/${s.currency.toLowerCase()}-to-${r.currency.toLowerCase()}/`;

// What a provider's quote delivers for several common amounts, best figure per column marked.
function amountsTable(ctx) {
  const amts = STEP_AMOUNTS[ctx.s.currency] || [ctx.amount];
  const rows = ctx.rows.filter((x) => !x.stale);
  if (!rows.length) return "";
  const vals = rows.map((x) => amts.map((a) => { const ev = R.evaluate(x.q, a); return ev ? ev.gets : 0; }));
  const best = amts.map((_, j) => Math.max(...vals.map((v) => v[j])));
  return `<p class="table-caption">What arrives in ${esc(ctx.r.name)} for common amounts, ${esc(dateLong)}</p><p class="scroll-hint">Swipe the table sideways to see what arrives for each amount.</p><div class="table-wrap amounts"><table class="rates-table">
<caption class="sr-only">What arrives in ${esc(ctx.r.name)} for common amounts, ${esc(dateLong)}</caption>
<thead><tr><th scope="col">Service</th><th scope="col">Rate</th><th scope="col">Fee</th>${amts.map((a) => `<th scope="col" class="num">${esc(plain(R.money(a, ctx.s.currency, 0)))}</th>`).join("")}</tr></thead>
<tbody>${rows.map((x, i) => `<tr><th scope="row"><a href="${link("../../", provPath(x.p))}">${esc(x.p.name)}</a>${x.q.variant ? ` <span class="variant">${esc(x.q.variant)}</span>` : ""}</th><td class="num">${R.rateStr(x.ev.rate)}</td><td>${esc(R.feeStr(x.q, ctx.s.currency).replace(/^Fee /, ""))}</td>${vals[i].map((v, j) => `<td class="num${v === best[j] && v > 0 ? " top" : ""}">${v > 0 ? esc(plain(R.money(v, ctx.r.currency))) : "–"}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="note">Rates and fees were checked for ${esc(plain(R.money(ctx.amount, ctx.s.currency, 0)))}. Some providers change their rate for much larger or smaller amounts, so confirm on their site. The highest figure in each column is in bold.</p>`;
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
// CSS and the browser scripts are written minified (see ASSET_TEXT and scripts/minify-assets.mjs).
for (const f of ASSET_FILES) fs.writeFileSync(path.join(OUT, "assets", f), ASSET_TEXT[f]);
function minifyCss(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{}:;,])\s*/g, "$1").replace(/;}/g, "}").trim();
}
copyDir(path.join(ROOT, "src/fonts"), path.join(OUT, "assets/fonts"));
copyDir(path.join(ROOT, "src/og"), path.join(OUT, "og"));
copyDir(path.join(ROOT, "src/logos"), path.join(OUT, "logos"));
copyDir(path.join(ROOT, "src/icons"), OUT);
copyDir(path.join(ROOT, "src/social"), path.join(OUT, "social"));
write("data/corridors.json", JSON.stringify(corridors));
write("data/providers.json", JSON.stringify(providersFile));
write("data/quotes.json", JSON.stringify(quotesFile));
write("data/midmarket.json", JSON.stringify(midmarket));
write("data/build-costs.json", JSON.stringify(buildCosts));
write("data/partners.json", JSON.stringify(partners));
const flightPlacesFile = path.join(ROOT, "data/flight-places.json");
if (!fs.existsSync(flightPlacesFile)) throw new Error("data/flight-places.json is missing. Run: node scripts/build-flight-places.mjs");
fs.copyFileSync(flightPlacesFile, path.join(OUT, "data/flight-places.json"));
// Published city factors only (null = not published), for saved plans priced by the Worker.
write("data/regional-factors.json", JSON.stringify({ countries: Object.fromEntries(Object.entries(regionalFactors.countries || {}).map(([cid, rc]) => [cid, { cities: Object.fromEntries(Object.entries(rc.cities || {}).filter(([, c]) => c.factor > 0).map(([slug, c]) => [slug, { name: c.name, factor: c.factor }])) }])) }));
write("data/history.json", JSON.stringify(history));
// House totals for the share pictures (/og/house.png) and the house-cost widget (/embed/house/), both drawn
// by the Worker. Same receipt and rates as the size tables on the calculator pages of this build.
function houseCards() {
  const rates = midmarket.rates || {};
  const round10 = (v) => (v > 0 ? Math.round(v / 10) * 10 : null);
  const sizesFor = (cid, factor) => Object.fromEntries(buildCosts.houses.map((h) => {
    const e = BC.regionalEstimate(buildCosts, cid, h.m2, 1, rates, {}, {}, factor);
    if (!e || !(e.total > 0)) return null;
    const top = e.stages.filter((g) => g.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 3).map((g) => [g.group, Math.round(g.cost)]);
    return [h.id, { m2: h.m2, total: Math.round(e.total), gbp: round10(fxAmount(e.total, e.currency, "GBP")), usd: round10(fxAmount(e.total, e.currency, "USD")), eur: round10(fxAmount(e.total, e.currency, "EUR")), top }];
  }).filter(Boolean));
  const countries = {};
  for (const [cid, c] of Object.entries(buildCosts.countries)) {
    const sizes = sizesFor(cid, 1);
    if (!Object.keys(sizes).length) continue;
    const cities = {};
    for (const [slug, city] of Object.entries(((regionalFactors.countries || {})[cid] || {}).cities || {})) {
      if (city.factor > 0) cities[slug] = { name: city.name, sizes: Math.abs(city.factor - 1) < 1e-9 ? null : sizesFor(cid, city.factor) };
    }
    countries[cid] = { name: c.name, currency: c.currency, converted: HOUSE_CONVERTED.has(cid), sizes, cities };
  }
  return { generatedAt: new Date(NOW).toISOString(), pricesUpdated: buildCosts.updated, pricesLabel: BUILD_DATE, countries };
}
write("data/house-cards.json", JSON.stringify(houseCards()));
const wiseFeed = path.join(ROOT, "data/wise-feed.json");
if (fs.existsSync(wiseFeed) && !DEMO) fs.copyFileSync(wiseFeed, path.join(OUT, "data/wise-feed.json"));
if (demoReports) write("data/reports-demo.json", JSON.stringify(demoReports));
write("data/site.json", JSON.stringify({ siteName: config.siteName, siteUrl: site, priorityRoutes: config.priorityRoutes || [], defaultAmounts: config.defaultAmounts, staleAfterHours: staleH, hideAfterHours: hideH, preferAutoAfterHours: config.preferAutoAfterHours, handLockHours: config.handLockHours, regionalAverageCost: config.regionalAverageCost, ga4MeasurementId: config.ga4MeasurementId || "", socialMediaBase: config.socialMediaBase || "", quoteCheckEnabled: QC_ON, quoteCheckAssets: { siteCss: V.css, qccss: V.qccss, app: V.app, report: V.qcreport, fonts: V.fonts } }));
write("data/quote-check/config.json", JSON.stringify({ ...QC, enabled: QC_ON }, null, 2));
write("data/quote-check/synonyms.json", JSON.stringify(QC_SYNONYMS, null, 2));
if (fs.existsSync(path.join(ROOT, "data/quote-check/fixtures"))) copyDir(path.join(ROOT, "data/quote-check/fixtures"), path.join(OUT, "data/quote-check/fixtures"));

const urls = [];
const S0 = corridors.senders.find((s) => s.id === "uk") || corridors.senders[0];
const R0 = corridors.receivers.find((r) => r.id === "kenya") || corridors.receivers[0];

// Home
const quotedRoutes = Object.keys(quotesFile.quotes || {}).filter((k) => (quotesFile.quotes[k] || []).length).length;
const quotedProviders = new Set(Object.values(quotesFile.quotes || {}).flat().map((q) => q.provider).filter((id) => providers[id])).size;
const homeProof = quotedProviders > 1
  ? `Live prices from ${quotedProviders} services on ${quotedRoutes} of our ${corridors.senders.length * corridors.receivers.length} routes, updated through the day. Each route shows only the services that send money on it.`
  : "Commissions never change the order.";
const yourRoutesHtml = `<section class="block your-routes" id="sf-your-routes" hidden><div class="wrap"><h2>Your routes</h2><div id="sf-your-routes-list"></div><p class="savings" id="sf-savings" hidden></p></div></section>`;
const homeCtx = routeContext(S0, R0, "", config.defaultAmounts[S0.currency]);
const homeFaqs = [
  ["What does SendFair do?", `SendFair helps Africans abroad build a house back home. It prices a simple house in ${Object.keys(buildCosts.countries).length} African countries, line by line, so a builder's lump-sum quote can be checked against materials, labour and the permit. It also compares money transfer services by the amount that arrives, so more of the money reaches the build. And it opens a flight search for the trip home; you book with the airline or booking site.`],
  ["How much does it cost to build a house back home?", "Pick the country and the size at the top of this page for a first figure. The full receipt then lets you choose the type of roof sheet, windows, doors, tiles, ceiling and paint. Land and the contractor's fee are not included, and every line shows its quantity and its source."],
  ["Does SendFair build the house or send the money?", "No. We do not build houses, and we do not send, hold or exchange money. The house figure is a receipt check, not a contractor's quote. The transfer ranking sends you to the provider to complete the transfer."],
  ["Do commissions change which service ranks first?", "No. The transfer ranking is sorted only by how much your family receives."],
  ["Does SendFair sell flights?", "No. The flight search opens Aviasales or Kiwi.com with live fares for your dates, and you book and pay there."]
];
write("index.html", page({
  prefix: "", canonical: "", bodyOnly: PREVIEW, og: "home", rank: false,
  title: PREVIEW ? config.siteName : `${config.siteName} Africa: Building Costs, Money Transfers & Flights`,
  description: `Building a house in Africa from abroad? Price it line by line in ${Object.keys(buildCosts.countries).length} countries, compare money transfers by what arrives, and find flights home.`,
  jsonld: [{ "@context": "https://schema.org", "@type": "WebSite", name: config.siteName, alternateName: "SendFair house cost calculator", url: site + "/", description: "SendFair helps Africans abroad build back home, send money home and fly home: it prices a simple house in African countries line by line, compares money transfers by what arrives, and opens a flight search for the trip home." },
    { "@context": "https://schema.org", "@type": "Organization", name: config.siteName, url: site + "/", logo: `${site}/icon-512.png`, email: config.contactEmail,
      ...(socialProfiles.length ? { sameAs: socialProfiles.map((s) => s.url) } : {}),
      ...(config.legalName || config.businessName ? { legalName: config.legalName || config.businessName } : {}), ...(config.founderName ? { founder: { "@type": "Person", name: config.founderName } } : {}), areaServed: [...corridors.senders, ...corridors.receivers].map((x) => x.iso2) },
    faqLd(homeFaqs),
    { "@context": "https://schema.org", "@type": "OfferCatalog", name: "SendFair services", itemListElement: serviceGroups("").flatMap((g) => g.items).map((it) => ({ "@type": "Offer", price: 0, priceCurrency: "USD", itemOffered: { "@type": "Service", name: it.name, description: it.text, url: new URL(it.href.replace(/^\.?\/?/, ""), site + "/").toString(), provider: { "@type": "Organization", name: config.siteName } } })) },
    appLd("SendFair house cost calculator and transfer comparison", site + "/", "Estimate the cost to build a house back home in Africa, then compare money transfers by the amount that arrives.")],
  bodyClass: "home-page",
  alternates: [{ lang: "en", href: `${site}/` }, { lang: "fr", href: `${site}/fr/` }, { lang: "sw", href: `${site}/sw/` }, { lang: "ar", href: `${site}/ar/` }, { lang: "x-default", href: `${site}/` }],
  body: houseHero("", storySteps()) + returnHouse("") + moneyMini("") + flyHome("") + homeGuides("") + `
<section class="block"><div class="wrap"><div class="section-head"><h2>Questions</h2></div>
${faqBlock(homeFaqs)}
</div></section>` + alerts(homeCtx, "", { compact: true })
}));
urls.push("");

// Route pages
for (const s of corridors.senders) {
  for (const r of corridors.receivers) {
    const rel = corridorPath(s, r), prefix = "../../";
    const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
    const fresh = ctx.rows.filter((x) => !x.stale);
    const top = fresh[0], last = fresh[fresh.length - 1], lead = R.leaders(ctx.rows);
    const who = lead.length > 1 ? `${R.names(lead)} tie for the most` : top ? `${top.p.name} delivers the most` : "";
    const names = [...new Set(ctx.rows.map((x) => x.p.name))];
    const nets = networks(r);
    const rCur = CURNAME[r.currency] || r.currency, sCur = CURNAME[s.currency] || s.currency;
    const amt = plain(R.money(ctx.amount, s.currency, 0));
    const title = cap(routeTitle(s, r, top));
    const description = top ? fitDescription([
      `${who} today: ${plain(R.money(top.gets, r.currency))} for ${amt}. Compare ${joinList(names.slice(0, 4))} by what arrives in ${r.name}${nets.length ? ` via ${joinList(nets.slice(0, 2))}, bank or cash pickup` : ""}.`,
      `${who} today: ${plain(R.money(top.gets, r.currency))} for ${amt}. Compare ${joinList(names.slice(0, 3))} by what arrives in ${r.name}${nets.length ? ` via ${nets[0]}, bank or cash` : ""}.`,
      `${who} today: ${plain(R.money(top.gets, r.currency))} for ${amt}. Compare ${joinList(names.slice(0, 3))} by what arrives in ${r.name}.`,
      `${who} today: ${plain(R.money(top.gets, r.currency))} for ${amt}. Compare ${names.length} services by what arrives in ${r.name}.`
    ]) : `Compare money transfer services from ${s.short} to ${r.name} by what actually arrives in ${rCur}, after fees and the exchange-rate markup.`;
    const freshNames = [...new Set(fresh.map((x) => x.p.name))], staleN = names.length - freshNames.length;
    // No checked price at all (for example Europe to DR Congo): say so first, with no ranking wording.
    const lede = !top && !freshNames.length && !staleN ? `We have no checked price for sending from ${esc(s.short)} to ${esc(r.name)} yet: none of the services we track publishes an online price for this route. The page lists the ways to receive in ${esc(r.name)} and the routes we can compare today.` : `${top ? `<strong>${esc(who)} today: ${esc(plain(R.money(top.gets, r.currency)))} for ${esc(amt)}.</strong> ` : ""}${freshNames.length > 1 ? `${freshNames.length} services checked today` : "Transfer services"}${staleN > 0 ? ` (${staleN} not rechecked today, shown below without a figure)` : ""}, ranked by how many ${esc(rCur)} arrive${nets.length ? ` by ${esc(joinList(nets))}, bank or cash pickup` : ""}. First-transfer offers are left out. ${top ? `Rates checked ${esc(dateLong)}.` : "No service publishes online prices for this route yet."}`;
    const mobileProv = [...new Set(fresh.filter((x) => (x.q.payout || []).includes("mobile")).map((x) => x.p.name))];
    const midTxt = ctx.mid && s.currency !== r.currency ? `1 ${s.currency} = ${R.rateStr(ctx.mid)} ${r.currency}` : "";
    const summary = top ? `<p id="sf-route-summary">On ${esc(dateLong)}, ${lead.length > 1 ? `<strong>${esc(R.names(lead))}</strong> tie for the most` : `<strong>${esc(top.p.name)}</strong> delivers the most`} from ${esc(s.short)} to ${esc(r.name)}: <strong>${esc(plain(R.money(top.gets, r.currency)))}</strong> for ${esc(amt)}${lead.length > 1 ? "" : `, at a rate of ${R.rateStr(top.ev.rate)} with ${esc(R.feeStr(top.q, s.currency).replace(/^Fee /, "a fee of ").replace(/^No fee$/, "no fee"))}`}.${last && last !== top ? ` The lowest of the ${fresh.length} services we checked, ${esc(last.p.name)}, delivers ${esc(plain(R.money(last.gets, r.currency)))}, so choosing well is worth ${esc(plain(R.money(top.gets - last.gets, r.currency)))} on this one transfer.` : ""}${midTxt ? ` The mid-market rate is ${esc(midTxt)}.` : ""}</p>` : "";
    const noPrice = !top && !freshNames.length;
    const faqs = [
      [`What is the cheapest way to send money from ${s.short} to ${r.name} today?`, top ? `Today ${who}: ${plain(R.money(top.gets, r.currency))} for ${amt}, after fees and exchange-rate margins. The order changes from day to day, so check the ranking on this page before each transfer.` : noPrice ? `We have no checked online price for this route yet, so there is no ranking to use. Compare the services listed on this page in their apps or at a branch, and use the mid-market figure as a guide.` : `It changes from day to day. The ranking on this page shows which service delivers the most ${rCur} for the amount you enter, after the transfer fee and the exchange-rate markup.`],
      ...(ctx.mid && s.currency !== r.currency ? [[`What is the ${s.currency} to ${r.currency} exchange rate today?`, `The mid-market rate is ${midTxt}.${top ? (() => {
        // The highest exchange rate is not always the most money: a fee can cancel it out. Name both.
        const hi = fresh.reduce((a, x) => (x.ev.rate > a.ev.rate ? x : a), fresh[0]);
        const hiFee = hi.ev.fee > 0.005 ? `, with a ${plain(R.money(hi.ev.fee, s.currency, 2))} fee` : ", with no fee";
        return hi.p.name === top.p.name
          ? ` ${hi.p.name} gives the highest exchange rate today, ${R.rateStr(hi.ev.rate)}${hiFee}, and also delivers the most.`
          : ` The highest exchange rate a service gives today is ${hi.p.name}'s ${R.rateStr(hi.ev.rate)}${hiFee}. ${top.p.name} delivers more, ${plain(R.money(top.gets, r.currency))} for ${amt}, because the fee matters too. That is why we rank by the amount that arrives.`;
      })() : ""}`]] : []),
      ...(ctx.mid && s.currency !== r.currency ? [[`How much is ${amt} in ${rCur}?`, `At the mid-market rate, ${amt} is ${plain(R.money(ctx.amount * ctx.mid, r.currency))}.${top ? ` After fees and margins, the best transfer service today delivers ${plain(R.money(top.gets, r.currency))}.` : ""}`]] : []),
      ...(nets.length ? [[`Can I send money from ${s.short} to ${nets[0]} in ${r.name}?`, mobileProv.length ? `Yes. Of the services we checked today, ${joinList(mobileProv)} pay out to mobile money in ${r.name}${nets.length > 1 ? `, which covers ${joinList(nets)}` : ""}. Choose "Mobile money" above the ranking to compare only those.` : noPrice ? `Mobile money is one way to receive in ${r.name}, but we have no checked online price for this route yet, so this page cannot say which service pays out that way today.` : `Several services pay out to mobile money in ${r.name}. Choose "Mobile money" above the ranking to see which ones were checked today.`]] : []),
      [`How long does a transfer from ${s.short} to ${r.name} take?`, `Mobile money transfers usually arrive within minutes once the provider has verified your payment. Bank deposits take from a few minutes to two working days, and cash pickup is usually ready the same day. Your first transfer can take longer while the provider checks your identity.`],
      [`How can people in ${r.name} receive the money?`, Object.entries(r.payout).map(([k, v]) => `${R.LABEL[k]}: ${v}`).join(". ") + "."],
      [`Why compare against the mid-market rate?`, `The mid-market rate is the midpoint between buying and selling prices on currency markets. Providers add a margin on top of it, so the gap between their rate and the mid-market rate is a hidden cost, even when the fee says zero.`],
      [`Is ${config.siteName} a money transfer service?`, `No. We compare services and send you to the provider to complete your transfer. We never hold your money or your card details. SendFair also estimates what it costs to build a house in ${r.name}.`],
      ...(() => {
        const est = BC.estimate(buildCosts, r.id, 110, 1, midmarket.rates || {});
        if (!est || !(est.total > 0)) return [];
        return [[`How much does it cost to build a house in ${r.name}?`, `A 3-bedroom bungalow, one floor, comes to about ${plain(R.money(est.total, est.currency))} for materials and trade days on prices updated ${BUILD_DATE}, without land or the contractor's fee. You can switch the roof sheet, windows, doors, tiles, ceiling and paint. The full list is on the Cost to build a house in ${r.name} page.`]];
      })()
    ];
    const trail = [[config.siteName, ""], [`Send money to ${r.name}`, hubPath(r)], [`${s.label} to ${r.name}`, rel]];
    const body = tool({
      ctx,
      heading: `Send money from ${esc(s.short)} to ${esc(r.name)}`,
      sub: lede
    }) + `
<nav class="secnav" aria-label="On this page"><div class="wrap"><a href="#rates">Rates by amount</a><a href="#history">Rate history</a><a href="#alerts">Rate alerts</a><a href="#tips">Good to know</a><a href="#faq">Questions</a></div></nav>
<section class="block"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h2 id="rates">${noPrice ? "No checked price for this route yet" : s.currency === r.currency ? esc(s.currency) + " transfer services compared" : esc(s.currency) + " to " + esc(r.currency) + ": today's rates by service"}</h2>
${summary}
${routeAbout(ctx)}
${amountsTable(ctx)}
<h2 id="faq">Questions about sending money to ${esc(r.name)}</h2>
${faqBlock(faqs)}
${config.whatsappNumber ? `<p class="wa"><a class="btn" href="https://wa.me/${esc(String(config.whatsappNumber).replace(/[^\d]/g, ""))}?text=${encodeURIComponent(`Hi SendFair, ${s.currency} to ${r.name} ${ctx.amount}`)}" target="_blank" rel="noopener">Ask us on WhatsApp</a></p>` : ""}
${peopleAlsoAsk({ prefix, country: r.id, sender: s.id, topic: "send" })}
${foldBox(`How to send money from ${esc(s.short)} to ${esc(r.name)}`, "Four steps, ways to receive and what to know first", `<ol class="howto">
<li>${noPrice ? `<strong>Compare in the app or at a branch.</strong> No service publishes an online price for this route yet, so there is no ranking to use. Open the services listed above and compare what they quote for your amount.` : `<strong>Compare today's options.</strong> Enter the amount you will pay above. The service at the top delivers the most ${esc(rCur)} after its fee and exchange-rate margin.`}</li>
<li><strong>Open an account with the provider.</strong> ${s.region === "gulf" ? `Services in ${esc(s.short)} must check your identity, so have your ${esc(s.idDoc || "residence ID")} ready. At an exchange house branch you can do this at the counter; apps check it on your phone.` : "Providers must check your identity, so have photo ID ready."} Your first transfer may take longer while this is done.</li>
<li><strong>Add your recipient.</strong> For mobile money${nets.length ? ` (${esc(joinList(nets))})` : ""}, you need their phone number registered for the wallet. For a bank deposit, their account number and bank. For cash pickup, their full name exactly as on their ID.</li>
<li><strong>Pay and track the transfer.</strong> ${s.region === "gulf" ? "Pay by bank transfer, debit card, wallet balance or cash at a branch, depending on the service." : "Bank transfers are often cheapest to pay with; cards can add a fee."} Check the final amount on the provider's screen before you confirm.</li>
</ol>
<h3>Ways to receive money in ${esc(r.name)}</h3>
<ul class="payout-list">${Object.entries(r.payout).map(([k, v]) => `<li><span>${R.LABEL[k]}</span><span>${esc(v)}</span></li>`).join("")}</ul>
${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}
<h3 id="tips">Good to know before you send</h3>
<ul class="tips">${tipsFor(s, r).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
${s.region === "gulf" ? `<p class="note"><a href="${link(prefix, GULF_GUIDE)}">Exchange house, bank, wallet or app? How the ways of sending from the Gulf compare</a></p>` : ""}`)}
<div id="history">${foldBox(`${esc(s.currency)} to ${esc(r.currency)} rate history`, "Day by day, and who led on this route", `${histChart(ctx)}
${(config.priorityRoutes || []).includes(ctx.key) ? routeHistoryNote(ctx) : ""}
${routeNotesBlock(ctx.key)}
${(() => { const w = winsFor(ctx.key); if (w.days < 3) return ""; return `<h3>Who delivered the most, day by day</h3><p>Over the last ${w.days} days we checked this route, ${esc(joinList(w.wins.slice(0, 4).map(([id, c]) => `${(providers[id] || { name: id }).name} on ${c}`)))}. Ties count for each service.</p>`; })()}
${s.currency !== r.currency ? `<p class="note"><a href="${link(prefix, `rates/${s.currency.toLowerCase()}-to-${r.currency.toLowerCase()}/`)}">${esc(s.currency)} to ${esc(r.currency)} converter and today's rate</a></p>` : ""}`)}</div>
${walletLinks(r, prefix)}
${houseNote(r, prefix)}
${routeGuideNote(s, r, prefix)}
${flyNote(r, prefix)}
${!PRUNE.monthlyGuides && (config.priorityRoutes || []).includes(`${s.id}-${r.id}`) && monthlyGuideOk(s, r) ? `<p class="fly-note"><a href="${link(prefix, `guides/best-way-to-send-money/${s.id}-to-${r.id}/`)}">This month's guide: the best way to send money from ${esc(s.short)} to ${esc(r.name)}</a></p>` : ""}
${foldBox("Other routes", `Every route from ${esc(s.short)}, and to ${esc(r.name)} from elsewhere`, `<ul class="route-links">${corridors.receivers.filter((x) => x.id !== r.id).map((x) => `<li><a href="${link(prefix, corridorPath(s, x))}">${esc(s.label)} to ${esc(x.name)}</a></li>`).join("")}${corridors.senders.filter((x) => x.id !== s.id).map((x) => `<li><a href="${link(prefix, corridorPath(x, r))}">${esc(x.label)} to ${esc(r.name)}</a></li>`).join("")}</ul>`)}
</div></div></section>` + reportSection(ctx) + alerts(ctx, prefix);
    // A route with no fresh quotes stays reachable but is kept out of search results and the sitemap until it is filled.
    write(rel + "index.html", page({
      prefix, canonical: rel, title, description, og: slug(s, r), noindex: !top,
      jsonld: [faqLd(faqs), crumbs(trail), rankItemList(ctx)],
      alternates: FR_RECEIVERS.has(r.id) ? [{ lang: "en", href: `${site}/${rel}` }, { lang: "fr", href: `${site}/${frRouteRel(s, r)}` }, { lang: "x-default", href: `${site}/${rel}` }] : [],
      init: { from: s.id, to: r.id, pageUrl: `${site}/${rel}` }, body
    }));
    if (top) urls.push(rel);
  }
}

// Amount-specific landing pages: /send-money/<route>/<amount>/. Same data and ranking as the route
// page, pre-filled with the amount. Every amount page is noindex (see below) and left out of the sitemap.
// Not built while PRUNE.amountPages is on.
if (!PRUNE.amountPages) for (const s of corridors.senders) {
  const pageAmounts = AMOUNT_PAGES[s.currency];
  if (!pageAmounts) continue;
  for (const r of corridors.receivers) {
    const routeRel = corridorPath(s, r), prefix = "../../../";
    const rCur = CURNAME[r.currency] || r.currency;
    for (const amount of pageAmounts) {
      const rel = amountPath(s, r, amount);
      const ctx = routeContext(s, r, prefix, amount);
      ctx.shareUrl = `${site}/${rel}`;
      const fresh = ctx.rows.filter((x) => !x.stale);
      const top = fresh[0], low = fresh.length > 1 ? fresh[fresh.length - 1] : null, lead = R.leaders(ctx.rows);
      const amtSym = amountLabel(amount, s.currency);
      const trail = [[config.siteName, ""], [`Send money to ${r.name}`, hubPath(r)], [`${s.label} to ${r.name}`, routeRel], [amtSym, rel]];
      // Near-duplicates of the route page: live and linked for visitors, kept out of search
      // ("noindex, follow", self canonical) and out of the sitemap.
      const noindex = "follow";
      let title, description, body, jsonld = [crumbs(trail)];
      if (top) {
        const feeNum = top.ev.fee > 0.004 ? plain(R.money(top.ev.fee, s.currency, 2)) : "";
        const feeTxt = feeNum ? `a ${feeNum} fee` : "no fee";
        const fast = fresh.filter((x) => x.q.speed).sort((a, b) => speedRank(a.q.speed) - speedRank(b.q.speed))[0];
        const bestName = lead.length > 1 ? R.names(lead) : top.p.name;
        const summary = `<p>On ${esc(dateLong)}, <strong>${esc(bestName)}</strong> ${lead.length > 1 ? "tie for the most" : "delivers the most"} for ${esc(amtSym)} from ${esc(s.short)} to ${esc(r.name)}: <strong>${esc(plain(R.money(top.gets, r.currency)))}</strong>, ${esc(feeTxt)}, at a rate of ${R.rateStr(top.ev.rate)}.</p>`;
        const vs = low && low !== top ? `<p>${esc(plain(R.money(top.gets - low.gets, r.currency)))} more arrives with ${esc(top.p.name)} than with ${esc(low.p.name)} for the same ${esc(amtSym)}.</p>` : "";
        const breakdown = `<h2>How the best option adds up</h2><p>${esc(top.p.name)} takes ${esc(amtSym)}${feeNum ? `, takes off ${esc(feeNum)}` : ""}, converts ${esc(plain(R.money(top.ev.sent, s.currency)))} at ${R.rateStr(top.ev.rate)}, and your family receives ${esc(plain(R.money(top.gets, r.currency)))}. The fee is only part of the price: the exchange rate is the other part.</p>`;
        const faqs = [
          [`What is the cheapest way to send ${amtSym} to ${r.name} today?`, `Today ${lead.length > 1 ? R.names(lead) + " tie for the most" : top.p.name + " delivers the most"}: ${plain(R.money(top.gets, r.currency))} for ${amtSym}, after fees and the exchange-rate margin. The order changes from day to day, so check this page before each transfer.`],
          [`Which service is fastest for ${amtSym} to ${r.name}?`, fast ? `${fast.p.name} is the quickest of the services checked for ${amtSym}, with a delivery time of ${fast.q.speed}. Others take longer; trust the time on the provider's own screen.` : `Delivery times vary by service and payout method. Mobile money is usually fastest; the provider's screen shows the time for your transfer.`],
          [`How much is the fee to send ${amtSym} to ${r.name}?`, `${top.p.name} charges ${feeNum ? feeNum : "no fee"} on ${amtSym}, then converts the rest at ${R.rateStr(top.ev.rate)}. Confirm the final amount on the provider's screen before you pay.`]
        ];
        title = fitTitle([
          `Send ${amtSym} (${s.currency}) to ${r.name}: ${plain(R.money(top.gets, r.currency))} with ${top.p.name}`,
          `Send ${amtSym} to ${r.name}: ${plain(R.money(top.gets, r.currency))} with ${top.p.name} today`,
          `Send ${amtSym} to ${r.name}: best ${s.currency} to ${r.currency} rate today`,
          `Send ${amtSym} to ${r.name}: compare ${s.currency} to ${r.currency} transfers`
        ]);
        description = fitDescription([
          `${amtSym} to ${r.name} today: ${top.p.name} delivers ${plain(R.money(top.gets, r.currency))}, the most of ${fresh.length} services checked. Compare fees and rates by what actually arrives.`,
          `${amtSym} to ${r.name}: ${top.p.name} delivers ${plain(R.money(top.gets, r.currency))} today, the most of ${fresh.length} services. Compare what actually arrives after fees.`,
          `Send ${amtSym} to ${r.name}: ${top.p.name} delivers ${plain(R.money(top.gets, r.currency))} today. Compare ${s.currency} to ${r.currency} services by what arrives.`
        ]);
        jsonld = [faqLd(faqs), crumbs(trail), rankItemList(ctx)];
        body = tool({ ctx, heading: `Send ${esc(amtSym)} to ${esc(r.name)}: who delivers the most today`, sub: `Compare ${fresh.length} services by how many ${esc(rCur)} arrive for ${esc(amtSym)} today. Rates checked ${esc(dateLong)}.` }) + `
<nav class="secnav" aria-label="On this page"><div class="wrap"><a href="#amounts">Other amounts</a><a href="#faq">Questions</a></div></nav>
<section class="block"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
${summary}
${vs}
${breakdown}
<h2 id="faq">Questions about sending ${esc(amtSym)} to ${esc(r.name)}</h2>
${faqBlock(faqs)}
<h2 id="amounts">Other amounts from ${esc(s.short)} to ${esc(r.name)}</h2>
<ul class="route-links">${pageAmounts.filter((a) => a !== amount).map((a) => `<li><a href="${link(prefix, amountPath(s, r, a))}">Send ${esc(amountLabel(a, s.currency))} to ${esc(r.name)}</a></li>`).join("")}</ul>
<p><a href="${link(prefix, routeRel)}">Compare all services from ${esc(s.short)} to ${esc(r.name)}</a></p>
</div></div></section>` + alerts(ctx, prefix);
      } else {
        title = `Send ${amtSym} to ${r.name}: ${s.currency} to ${r.currency} transfer services`;
        description = `Compare ${s.currency} to ${r.currency} transfer services from ${s.short} to ${r.name} by what actually arrives. No online price for ${amtSym} is published yet.`;
        body = tool({ ctx, heading: `Send ${esc(amtSym)} to ${esc(r.name)}: who delivers the most today`, sub: ctx.anyQuotes ? `Quotes for ${esc(amtSym)} from ${esc(s.short)} to ${esc(r.name)} are being rechecked.` : `No service publishes an online price for ${esc(amtSym)} from ${esc(s.short)} to ${esc(r.name)} yet.` }) + `
<section class="block"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<p>${ctx.anyQuotes ? "The last check is older than three days, so it is hidden until we recheck it." : `We have no online price checked for this route yet. Compare the services below in their apps or at a branch. There is no ranking until an online quote for ${esc(amtSym)} is published.`}</p>
<p><a href="${link(prefix, routeRel)}">See the ${esc(s.label)} to ${esc(r.name)} route page</a></p>
</div></div></section>`;
      }
      write(rel + "index.html", page({ prefix, canonical: rel, title, description, noindex, jsonld, init: { from: s.id, to: r.id, amount, pageUrl: `${site}/${rel}` }, body }));
    }
  }
}

// All routes: every country hub and route (with today's best), the service reviews, head-to-heads and
// exchange rates. The header's "All routes" link and the homepage point here.
{
  const rel = "send-money-to/", prefix = "../";
  const trail = [[config.siteName, ""], ["All routes", rel]];
  const n = corridors.senders.length * corridors.receivers.length;
  const hubCtx = routeContext(S0, R0, prefix, config.defaultAmounts[S0.currency]);
  const fold = foldBox;
  const provs = providersWithQuotes();
  const body = tool({ ctx: hubCtx, bare: true,
    heading: "Compare money transfers to Africa",
    sub: `Pick where you send from and to. Every service is ranked by what your family receives after the fee and the exchange rate, on ${n} routes from ${esc(allSendersText)}. Commissions never change the order.` }) + `
<section class="block"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h2 id="countries">Send money to a country</h2>
<ul class="route-links big">${corridors.receivers.map((r) => `<li><a href="${link(prefix, hubPath(r))}">${esc(r.name)}</a></li>`).join("")}</ul>
<p class="note">Routes from the Gulf states are listed but not ranked yet. <a href="${link(prefix, "methodology/")}">How we rank</a></p>
${corridorGrid(prefix, { fold: true })}
${fold(`Services we compare (${provs.length})`, "Reviews, fees and where each one sends", `<ul class="route-links big">${provs.map((p) => `<li><a class="with-badge" href="${link(prefix, provPath(p))}">${R.badge(p)}${esc(p.name)} review</a></li>`).join("")}</ul>`)}
${PRUNE.compare ? "" : fold("Head to head", "Two services side by side", `<ul class="route-links">${vsPairs().map(([a, b]) => `<li><a href="${link(prefix, vsPath(a, b))}">${esc(a.name)} vs ${esc(b.name)}</a></li>`).join("")}</ul>`)}
${fold("Exchange rates today", "Mid-market rate for each currency pair", `<ul class="route-links">${ratePairs.map(({ s, r }) => `<li><a href="${link(prefix, ratePath(s, r))}">${s.currency} to ${r.currency}</a></li>`).join("")}</ul>
<p><a class="btn btn-ghost" href="${link(prefix, "rates/")}">All exchange rates</a></p>`)}
</div></div></section>` + alerts(hubCtx, prefix, { compact: true });
  write(rel + "index.html", page({
    prefix, canonical: rel, title: `All money transfer routes to Africa · ${config.siteName}`,
    description: `Compare money transfers on ${n} routes from ${allSendersText} to ${corridors.receivers.length} African countries, with today's best service on each.`,
    jsonld: [crumbs(trail)], body
  }));
  urls.push(rel);
}

// Country pages: "Send money to Kenya"
for (const r of corridors.receivers) {
  const rel = hubPath(r), prefix = "../../";
  const nets = networks(r), rCur = CURNAME[r.currency] || r.currency;
  const lines = corridors.senders.map((s) => {
    const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
    return { s, ctx, top: ctx.rows.find((x) => !x.stale), lead: R.leaders(ctx.rows) };
  });
  const names = [...new Set(lines.flatMap((l) => l.ctx.rows.map((x) => x.p.name)))];
  const faqs = [
    [`What is the cheapest way to send money to ${r.name}?`, `It depends on where you send from and how much. Today: ${lines.filter((l) => l.top).map((l) => `from ${l.s.short}, ${l.lead.length > 1 ? R.names(l.lead) + " (tied)" : l.top.p.name} (${plain(R.money(l.top.gets, r.currency))} for ${plain(R.money(l.ctx.amount, l.s.currency, 0))})`).join("; ") || "rates are being checked"}.`],
    [`How can people in ${r.name} receive money from abroad?`, Object.entries(r.payout).map(([k, v]) => `${R.LABEL[k]}: ${v}`).join(". ") + "."],
    [`Which services send money to ${r.name}?`, names.length ? `We compare ${joinList(names)} on routes to ${r.name}, ranked by the amount that arrives.` : `Several international services send to ${r.name}; we are checking today's rates.`],
    ...(() => {
      const est = BC.estimate(buildCosts, r.id, 110, 1, midmarket.rates || {});
      if (!est || !(est.total > 0)) return [];
      return [[`How much does a house cost to build in ${r.name}?`, `A 3-bedroom bungalow, one floor, comes to about ${plain(R.money(est.total, est.currency))} for materials and trade days on prices updated ${BUILD_DATE}, without land or the contractor's fee. SendFair is a transfer comparison and a house-cost check. Open Cost to build a house in ${r.name} to switch the roof sheet, windows, doors, tiles, ceiling and paint.`]];
    })()
  ];
  const trail = [[config.siteName, ""], [`Send money to ${r.name}`, rel]];
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
${photoBanner(r.id, "hub")}
<h1>Send money to ${esc(r.name)}</h1>
<p class="lede">Compare what arrives in ${esc(r.name)} from the UK, the US, Europe, Canada and Australia${lines.some((l) => l.s.region === "gulf" && l.ctx.anyQuotes) ? " and the Gulf states" : ""}, in ${esc(rCur)}${nets.length ? ` by ${esc(joinList(nets))}, bank or cash pickup` : ""}. Ranked by the amount your family receives, rates checked ${esc(dateLong)}. If the money is for a house, the calculator further down prices the build in ${esc(r.name)}.</p>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Sending from</th><th scope="col">You pay</th><th scope="col">Best today</th><th scope="col" class="num">They get</th><th scope="col"></th></tr></thead>
<tbody>${lines.filter((l) => l.s.region !== "gulf" || lines.some((m) => m.s.region === "gulf" && m.ctx.anyQuotes)).map((l, i, arr) => `${i && l.s.region !== arr[i - 1].s.region ? `<tr class="group"><th scope="rowgroup" colspan="5">From the Gulf · <a href="${link(prefix, GULF_GUIDE)}">ways of sending compared</a></th></tr>` : ""}<tr><th scope="row">${esc(l.s.name)}</th><td class="num">${esc(plain(R.money(l.ctx.amount, l.s.currency, 0)))}</td><td>${l.top ? esc(l.lead.length > 1 ? l.lead.map((x) => x.p.name).join(", ") + " (tie)" : l.top.p.name) : "Being checked"}</td><td class="num top">${l.top ? esc(plain(R.money(l.top.gets, r.currency))) : "–"}</td><td><a href="${link(prefix, corridorPath(l.s, r))}">Compare all</a></td></tr>`).join("")}${lines.some((m) => m.s.region === "gulf") && !lines.some((m) => m.s.region === "gulf" && m.ctx.anyQuotes) ? `<tr class="group"><th scope="rowgroup" colspan="5">From the Gulf: rates are being added · <a href="${link(prefix, GULF_GUIDE)}">ways of sending compared</a></th></tr>` : ""}</tbody>
</table></div>
<h2>Ways to receive money in ${esc(r.name)}</h2>
<ul class="payout-list">${Object.entries(r.payout).map(([k, v]) => `<li><span>${R.LABEL[k]}</span><span>${esc(v)}</span></li>`).join("")}</ul>
${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}
${walletLinks(r, prefix)}
${houseNote(r, prefix)}
${flyNote(r, prefix)}
<h2>Good to know before you send to ${esc(r.name)}</h2>
<ul class="tips">${[...(TIPS[r.id] || []), ...TIPS_ALL].map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
<h2>Questions</h2>
${faqBlock(faqs)}
${guideList(prefix, [...guidesForCountry(r.id, "send-money"), ...guidesForCountry(r.id, "build-a-house")].slice(0, 6), `Guides for ${r.name}`)}
${foldBox(`More for ${esc(r.name)}`, "", `<ul class="route-links">${moreLinksFor(GROWTH, r.id, { bestApps: new Set(corridors.senders.filter((s) => s.region !== "gulf").flatMap((s) => routeContext(s, r, prefix, config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale).map((x) => x.p.id))).size >= 2 }).map(([t, rel]) => `<li><a href="${link(prefix, rel)}">${esc(t)}</a></li>`).join("")}</ul>`)}
${foldBox("Compare a route", `Every sending country to ${esc(r.name)}`, `<ul class="route-links">${corridors.senders.map((s) => `<li><a href="${link(prefix, corridorPath(s, r))}">${esc(s.label)} to ${esc(r.name)}</a></li>`).join("")}</ul>`)}
</div></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home",
    title: fitTitle([`Send money to ${r.name}: cheapest services compared (${MONTH_SHORT})`, `Send money to ${r.name}: best rates (${MONTH_SHORT})`, `Send money to ${r.name}: today's best rates compared`]),
    description: (() => {
      const l = lines.find((x) => x.top && x.lead.length === 1);
      const best = l ? `Today from ${l.s.short}, ${l.top.p.name} delivers ${plain(R.money(l.top.gets, r.currency))} for ${plain(R.money(l.ctx.amount, l.s.currency, 0))}.` : "";
      return fitDescription([
        `${best} Compare every service sending money to ${r.name} by what arrives after fees and the exchange-rate margin.`.trim(),
        `${best} Every service to ${r.name} ranked by what arrives after the fee and the exchange-rate margin.`.trim(),
        `${best} Compare every service to ${r.name} by what arrives after fees.`.trim(),
        `Compare every service that sends money to ${r.name}, ranked by what actually arrives after fees and the exchange-rate margin. Updated automatically.`
      ]);
    })(),
    jsonld: [faqLd(faqs), crumbs(trail)],
    alternates: FR_RECEIVERS.has(r.id) ? [{ lang: "en", href: `${site}/${rel}` }, { lang: "fr", href: `${site}/${frHubRel(r)}` }, { lang: "x-default", href: `${site}/${rel}` }] : ["kenya", "tanzania", "uganda"].includes(r.id) ? [{ lang: "en", href: `${site}/${rel}` }, { lang: "sw", href: `${site}/sw/tuma-pesa/${r.id}/` }, { lang: "x-default", href: `${site}/${rel}` }] : [],
    body }));
  urls.push(rel);
}

// Provider lines: every route a provider has a quote on, with its rank there.
const providerLines = (p, prefix) => {
  const lines = [];
  for (const s of corridors.senders) for (const r of corridors.receivers) {
    const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
    const i = ctx.rows.findIndex((x) => x.p.id === p.id);
    if (i >= 0) lines.push({ s, r, ctx, x: ctx.rows[i], pos: ctx.rows[i].pos || i + 1, of: ctx.rows.length });
  }
  return lines;
};
function rankItemList(ctx) {
  const rows = ctx.rows.filter((x) => !x.stale).slice(0, 10);
  if (!rows.length) return null;
  return {
    "@context": "https://schema.org", "@type": "ItemList",
    name: `Services ranked by the amount that arrives for ${ctx.s.label} to ${ctx.r.name}`,
    itemListElement: rows.map((x, i) => ({
      "@type": "ListItem", position: i + 1,
      item: {
        "@type": "FinancialProduct",
        name: x.p.name,
        ...(x.p.website ? { url: x.p.website } : {}),
        additionalProperty: { "@type": "PropertyValue", name: "Amount received", value: Math.round(x.gets), unitText: ctx.r.currency },
        offers: { "@type": "Offer", price: Math.round(x.ev.fee * 100) / 100, priceCurrency: ctx.s.currency, ...(x.q.checkedAt ? { validFrom: x.q.checkedAt } : {}) }
      }
    }))
  };
}
function providerOrgLd(p) {
  const sameAs = [p.website, p.rating && p.rating.url].filter(Boolean);
  const ld = { "@context": "https://schema.org", "@type": "Organization", name: p.name, ...(p.website ? { url: p.website } : {}), ...(sameAs.length ? { sameAs } : {}) };
  // No aggregateRating: the scores are Trustpilot's, and Google's review-snippet rules forbid marking up
  // ratings gathered from other websites. The Trustpilot profile is linked through sameAs instead.
  return ld;
}
const ratingLine = (p) => p.rating ? `<a href="${esc(p.rating.url)}" target="_blank" rel="noopener">Trustpilot ${p.rating.score}/5</a> (${esc(p.rating.label)}, ${Number(p.rating.reviews).toLocaleString("en")} reviews)` : "Not rated yet";

// Provider review pages: "Wise review: rates, fees and ratings for sending money to Africa"
for (const p of providersWithQuotes()) {
  const rel = provPath(p), prefix = "../../";
  const lines = providerLines(p, prefix);
  const fresh = lines.filter((l) => !l.x.stale);
  const firsts = fresh.filter((l) => l.pos === 1).length;
  const noFee = fresh.filter((l) => l.x.ev.fee < 0.005).length;
  const avgCost = fresh.filter((l) => l.x.cost != null);
  const costPct = avgCost.length ? avgCost.reduce((a, l) => a + Math.max(0, l.x.cost), 0) / avgCost.length * 100 : null;
  const countries = [...new Set(lines.map((l) => l.r.name))];
  const senders = [...new Set(lines.map((l) => l.s.short))];
  const missing = corridors.receivers.filter((r) => !countries.includes(r.name)).map((r) => r.name);
  const payouts = [...new Set(lines.flatMap((l) => l.x.q.payout || []))].map((m) => R.LABEL[m]);
  const notes = [...new Set(lines.map((l) => l.x.q.note).filter(Boolean))];
  const trail = [[config.siteName, ""], [`${p.name} review`, rel]];
  const strengths = [], watch = [];
  if (firsts) strengths.push(`Delivers the most on ${firsts} of ${fresh.length} routes we checked today.`);
  if (noFee) strengths.push(`No transfer fee on ${noFee} of ${fresh.length} routes (the cost is in the exchange rate).`);
  if (p.rating && p.rating.score >= 4.5) strengths.push(`Highly rated by customers: ${p.rating.score}/5 on Trustpilot from ${Number(p.rating.reviews).toLocaleString("en")} reviews.`);
  if (payouts.length > 2) strengths.push(`Pays out by ${joinList(payouts.map((x) => x.toLowerCase()))}.`);
  if (costPct != null && costPct > 1.5) watch.push(`Average total cost of ${costPct.toFixed(1)}% against the mid-market rate on our routes, so check the alternatives.`);
  if (missing.length) watch.push(`We don't have ${p.name} rates for ${joinList(missing)}.`);
  if ((p.payIn || []).length === 1) watch.push(`Payment by ${p.payIn[0].toLowerCase()} only.`);
  if (p.rating && p.rating.score < 4.3) watch.push(`Customer rating of ${p.rating.score}/5 on Trustpilot is below most services here.`);
  const faqs = [
    [`Is ${p.name} the cheapest way to send money to Africa?`, `On the routes we checked on ${dateLong}, ${p.name} delivers the most on ${firsts} of ${fresh.length}. Which service is cheapest depends on the route and the amount, so compare before each transfer.`],
    [`Which countries does ${p.name} send to that SendFair compares?`, `${joinList(countries)}, from ${joinList(senders)}.`],
    [`How do I pay ${p.name}?`, (p.payIn || []).length ? `${joinList(p.payIn)}. Card payments can cost more than a bank transfer.` : `See ${p.name}'s website for payment options.`],
    [`Is ${p.name} safe?`, `${p.name} is a licensed money transfer service in the countries it operates in. Before sending, you can check its licence with the regulator where you live: ${regulatorText([...new Set(lines.map((l) => l.s))])}.${p.rating ? ` Customers rate it ${p.rating.score}/5 on Trustpilot.` : ""}`]
  ];
  const others = providersWithQuotes().filter((o) => o.id !== p.id);
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1 class="with-badge">${R.badge(p, "b-lg")}<span>${esc(p.name)} review: rates, fees and ratings for Africa</span></h1>
<p class="lede">How ${esc(p.name)} compares on ${lines.length} routes to ${esc(joinList(countries))}, using rates checked on ${esc(dateLong)}.</p>
${GROWTH.regulators.providers.some((g) => g.id === p.id) ? `<p><a href="${link(prefix, `providers/${p.id}/is-it-safe/`)}">Is ${esc(p.name)} safe? Licences and ratings</a></p>` : ""}
<div class="facts">
  <div><span class="k">Customer rating</span><span class="v">${ratingLine(p)}</span></div>
  <div><span class="k">Most money home</span><span class="v">${firsts} of ${fresh.length} routes today</span></div>
  ${(() => { let days = 0, won = 0; for (const l of lines) { const w = winsFor(l.ctx.key); days += w.days; won += (w.wins.find(([id]) => id === p.id) || [0, 0])[1]; } return days >= 6 ? `<div><span class="k">Last 30 days</span><span class="v">Most money home on ${won} of ${days} route-days</span></div>` : ""; })()}
  <div><span class="k">Average cost vs mid-market</span><span class="v">${costPct == null ? "–" : costPct.toFixed(1) + "%"}</span></div>
  <div><span class="k">Ways to pay</span><span class="v">${esc(joinList(p.payIn || []) || "See provider")}</span></div>
  <div><span class="k">Ways to receive</span><span class="v">${esc(joinList(payouts) || "–")}</span></div>
</div>
${strengths.length ? `<h2>Strengths</h2><ul class="tips">${strengths.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
${watch.length ? `<h2>Worth knowing</h2><ul class="tips">${watch.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
<h2>${esc(p.name)} rates on every route</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Route</th><th scope="col">Rate</th><th scope="col">Fee</th><th scope="col">You pay</th><th scope="col" class="num">They get</th><th scope="col">Rank</th></tr></thead>
<tbody>${lines.map((l) => `<tr><th scope="row"><a href="${link(prefix, corridorPath(l.s, l.r))}">${esc(l.s.label)} to ${esc(l.r.name)}</a></th><td class="num">${R.rateStr(l.x.ev.rate)}</td><td>${esc(R.feeStr(l.x.q, l.s.currency).replace(/^Fee /, ""))}</td><td class="num">${esc(plain(R.money(l.ctx.amount, l.s.currency, 0)))}</td><td class="num${l.pos === 1 ? " top" : ""}">${esc(plain(R.money(l.x.gets, l.r.currency)))}</td><td>${l.x.stale ? "Not rechecked" : `${l.x.tied ? "Joint " : ""}${ordinal(l.pos)} of ${l.of}`}</td></tr>`).join("")}</tbody>
</table></div>
${notes.length ? `<p class="note">${notes.map(esc).join(" ")}</p>` : ""}
<p><a class="btn" href="${esc(hrefFor(prefix)(p, "provider-page"))}" target="_blank" rel="sponsored nofollow noopener">Go to ${esc(p.name)}</a></p>
<p class="note">Sending the money to build? <a href="${link(prefix, "cost-to-build/")}">Estimate the cost of a house back home</a>, then come back here to see which service delivers the most of it.</p>
${PRUNE.compare ? "" : `<h2>${esc(p.name)} compared with</h2>
<ul class="route-links">${others.filter((o) => vsPairs().some(([a, b]) => (a.id === p.id && b.id === o.id) || (b.id === p.id && a.id === o.id))).map((o) => { const [a, b] = vsPairs().find(([a, b]) => (a.id === p.id && b.id === o.id) || (b.id === p.id && a.id === o.id)); return `<li><a href="${link(prefix, vsPath(a, b))}">${esc(p.name)} vs ${esc(o.name)}</a></li>`; }).join("")}</ul>`}
<h2>Questions about ${esc(p.name)}</h2>
${faqBlock(faqs)}
</div></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home",
    title: `${p.name} review: rates, fees and ratings for Africa`,
    description: `${p.name} on ${lines.length} routes to Africa: today's rates and fees, how often it delivers the most, ways to pay and receive, and its ${p.rating ? `${p.rating.score}/5 Trustpilot rating` : "customer rating"}.`,
    jsonld: [faqLd(faqs), crumbs(trail), providerOrgLd(p)], body }));
  urls.push(rel);
}

// Head-to-head pages: "Wise vs Remitly". Not built while PRUNE.compare is on.
if (!PRUNE.compare) for (const [A, B] of vsPairs()) {
  const rel = vsPath(A, B), prefix = "../../";
  const rows = [];
  for (const s of corridors.senders) for (const r of corridors.receivers) {
    const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
    const a = ctx.rows.find((x) => x.p.id === A.id && !x.stale), b = ctx.rows.find((x) => x.p.id === B.id && !x.stale);
    if (a && b) rows.push({ s, r, ctx, a, b });
  }
  if (!rows.length) {
    write(rel + "index.html", page({ prefix, canonical: rel, og: "home",
      title: compareTitle(A, B),
      description: `${A.name} vs ${B.name} compared on cost, fees, ways to pay and Trustpilot ratings.`,
      jsonld: [crumbs([[config.siteName, ""], [`${A.name} vs ${B.name}`, rel]])],
      body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav(prefix, [[config.siteName, ""], [`${A.name} vs ${B.name}`, rel]])}<h1>${esc(A.name)} vs ${esc(B.name)}</h1><p>We don't have a current head-to-head for these two on any route we've checked recently. Try again after the next rate check, or read the reviews below.</p><p><a href="${link(prefix, provPath(A))}">${esc(A.name)} review</a> · <a href="${link(prefix, provPath(B))}">${esc(B.name)} review</a></p></article></div></section>` }));
    urls.push(rel);
    continue;
  }
  const winsA = rows.filter((x) => Math.round(x.a.gets) > Math.round(x.b.gets)).length, winsB = rows.filter((x) => Math.round(x.b.gets) > Math.round(x.a.gets)).length;
  const ties = rows.length - winsA - winsB;
  const lead = winsA === winsB ? null : winsA > winsB ? A : B;
  const trail = [[config.siteName, ""], [`${A.name} vs ${B.name}`, rel]];
  const shared = rows.map((x) => `${x.s.id}-${x.r.id}`), hdA = bestDays(A.id, shared), hdB = bestDays(B.id, shared), nDays = HIST_DAYS().length;
  const histLine = hdA + hdB > 0 ? ` Over the last ${nDays} days of checks, ${hdA >= hdB ? A.name : B.name} gave the most on more route-days (${Math.max(hdA, hdB)} vs ${Math.min(hdA, hdB)}).` : "";
  const verdict = lead ? `On the ${rows.length} routes both cover, ${lead.name} delivers more on ${Math.max(winsA, winsB)} and ${lead === A ? B.name : A.name} on ${Math.min(winsA, winsB)}${ties ? `, with ${ties} tied` : ""} (rates checked ${dateLong}).` : `On the ${rows.length} routes both cover, they each deliver more on ${winsA}${ties ? `, with ${ties} tied` : ""} (rates checked ${dateLong}).`;
  const faqs = [
    [`Is ${A.name} or ${B.name} cheaper for sending money to Africa?`, verdict + " The answer changes by route and amount, so compare on the day you send."],
    [`Which is rated better, ${A.name} or ${B.name}?`, A.rating && B.rating ? `On Trustpilot, ${A.name} has ${A.rating.score}/5 from ${Number(A.rating.reviews).toLocaleString("en")} reviews and ${B.name} has ${B.rating.score}/5 from ${Number(B.rating.reviews).toLocaleString("en")} reviews.` : "We show Trustpilot ratings where available."],
    [`How do you pay ${A.name} and ${B.name}?`, `${A.name}: ${joinList(A.payIn || ["see provider"])}. ${B.name}: ${joinList(B.payIn || ["see provider"])}.`]
  ];
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(A.name)} vs ${esc(B.name)}: which sends more to Africa?</h1>
<p class="lede"><strong>${esc(verdict)}</strong>${esc(histLine)}</p>
<div class="vs-cards">${[A, B].map((P) => `<div class="vs-card"><h2 class="with-badge">${R.badge(P, "b-md")}${esc(P.name)}</h2><dl>
<div><dt>Delivers more</dt><dd>${P === A ? winsA : winsB} of ${rows.length} shared routes</dd></div>
<div><dt>Rating</dt><dd>${ratingLine(P)}</dd></div>
<div><dt>Ways to pay</dt><dd>${esc(joinList(P.payIn || []) || "See provider")}</dd></div></dl>
<a class="btn" href="${esc(hrefFor(prefix)(P, "compare"))}" target="_blank" rel="sponsored nofollow noopener">Go to ${esc(P.name)}</a> <a href="${link(prefix, provPath(P))}">Full review</a></div>`).join("")}</div>
<h2>Route by route</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Route</th><th scope="col">You pay</th><th scope="col" class="num">${esc(A.name)}</th><th scope="col" class="num">${esc(B.name)}</th><th scope="col" class="num">Difference</th></tr></thead>
<tbody>${rows.map((x) => `<tr><th scope="row"><a href="${link(prefix, corridorPath(x.s, x.r))}">${esc(x.s.label)} to ${esc(x.r.name)}</a></th><td class="num">${esc(plain(R.money(x.ctx.amount, x.s.currency, 0)))}</td><td class="num${Math.round(x.a.gets) > Math.round(x.b.gets) ? " top" : ""}">${esc(plain(R.money(x.a.gets, x.r.currency)))}</td><td class="num${Math.round(x.b.gets) > Math.round(x.a.gets) ? " top" : ""}">${esc(plain(R.money(x.b.gets, x.r.currency)))}</td><td class="num">${Math.round(x.a.gets) === Math.round(x.b.gets) ? "Tie" : esc(plain(R.money(Math.abs(x.a.gets - x.b.gets), x.r.currency, Math.max(x.a.gets, x.b.gets) >= 1000 ? 0 : 2)))}</td></tr>`).join("")}</tbody>
</table></div>
<p class="note">Amounts are what arrives for a typical transfer, after fees and exchange-rate margins. The higher figure on each route is in bold. Other services may beat both: open a route to see the full ranking.</p>
<h2>Compare on your route</h2>
<ul class="route-links">${rows.map((x) => `<li><a href="${link(prefix, vsRoutePath(A, B, x.s, x.r))}">${esc(A.name)} vs ${esc(B.name)} on ${esc(x.s.label)} to ${esc(x.r.name)}</a></li>`).join("")}</ul>
<h2>What sets them apart</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col"></th><th scope="col">${esc(A.name)}</th><th scope="col">${esc(B.name)}</th></tr></thead>
<tbody>${[
  ["Routes we compare", (P) => String(providerLines(P, prefix).length)],
  ["Ways to receive", (P) => joinList([...new Set(providerLines(P, prefix).flatMap((l) => l.x.q.payout || []))].map((m) => R.LABEL[m])) || "–"],
  ["Ways to pay", (P) => joinList(P.payIn || []) || "See provider"],
  ["Delivery time", (P) => [...new Set(providerLines(P, prefix).map((l) => l.x.q.speed).filter(Boolean))].slice(0, 3).join("; ") || "Not shown by the provider"],
  ["Typical cost vs mid-market", (P) => { const c = providerLines(P, prefix).filter((l) => !l.x.stale && l.x.cost != null).map((l) => Math.max(0, l.x.cost)); return c.length ? (c.reduce((a, b) => a + b, 0) / c.length * 100).toFixed(1) + "%" : "–"; }],
  ["Trustpilot", (P) => P.rating ? `${P.rating.score}/5 (${Number(P.rating.reviews).toLocaleString("en")} reviews)` : "Not rated yet"]
].map(([k, f]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(f(A))}</td><td>${esc(f(B))}</td></tr>`).join("")}</tbody></table></div>
<p>${esc(winsA === winsB ? `Neither is cheaper across the board. Pick by route: on each line above, the bold figure is the one that delivers more today.` : `${lead.name} delivers more on most shared routes today, but ${lead === A ? B.name : A.name} wins on ${Math.min(winsA, winsB)}, so check your own route.`)} Speed, the ways your family can collect the money and how you can pay also matter: a slightly lower amount can be worth it if it reaches a mobile wallet in minutes.</p>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>`;
  // Every "A vs B" page is built from the same table, so they stay reachable for readers but are kept out of
  // search results and the sitemap (AdSense review, December 2026: scaled, templated pages).
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home", noindex: "follow",
    title: compareTitle(A, B),
    description: `${A.name} vs ${B.name} on ${rows.length} routes to Africa: today's amounts delivered, fees, ways to pay and Trustpilot ratings, side by side.`,
    jsonld: [faqLd(faqs), crumbs(trail)], body }));
}

// Route-specific head-to-head pages: /compare/<a>-vs-<b>/<from>-to-<country>/. Only generated where
// both providers have a live quote on that route. Not built while PRUNE.compare is on.
if (!PRUNE.compare) {
  const cache = new Map();
  for (const s of corridors.senders) {
    for (const r of corridors.receivers) {
      const prefix = "../../../";
      const key = `${s.id}-${r.id}`;
      if (!cache.has(key)) cache.set(key, routeContext(s, r, prefix, config.defaultAmounts[s.currency]));
      const ctx = cache.get(key);
      const fresh = ctx.rows.filter((x) => !x.stale);
      if (fresh.length < 2) continue;
      const sCur = CURNAME[s.currency] || s.currency, rCur = CURNAME[r.currency] || r.currency;
      const amt = config.defaultAmounts[s.currency];
      const amtSym = amountLabel(amt, s.currency);
      const amts = cmpAmounts(s);
      const delivery = (x) => { const rep = ctx.reports && ctx.reports[x.p.id]; return rep && rep.n >= 3 ? `${rep.typical} (from ${rep.n} user reports)` : (x.q.speed || "Not shown by the provider"); };
      const payout = (x) => (x.q.payout || []).map((m) => R.LABEL[m]).join(", ") || "Not stated";
      for (const [A, B] of vsList) {
        const a = fresh.find((x) => x.p.id === A.id), b = fresh.find((x) => x.p.id === B.id);
        if (!a || !b) continue;
        const rel = vsRoutePath(A, B, s, r);
        const at = (x, amt2) => { const ev = R.evaluate(x.q, amt2); return ev ? ev.gets : 0; };
        const win = (g1, g2) => { const hi = Math.max(g1, g2), lo = Math.min(g1, g2); if (!(hi > 0)) return null; return (hi - lo) / hi < 0.005 ? null : (g1 > g2 ? A : B); };
        const aGets = a.gets, bGets = b.gets, wTop = win(aGets, bGets);
        const verdict = wTop
          ? `On ${dateLong}, ${wTop.name} delivers more than ${wTop === A ? B.name : A.name} for ${amtSym} on ${s.label} to ${r.name}: ${plain(R.money(wTop === A ? aGets : bGets, r.currency))} vs ${plain(R.money(wTop === A ? bGets : aGets, r.currency))}.`
          : `On ${dateLong}, ${A.name} and ${B.name} are about the same for ${amtSym} on ${s.label} to ${r.name}: ${plain(R.money(aGets, r.currency))} vs ${plain(R.money(bGets, r.currency))}.`;
        const hA = bestDays(A.id, [key]), hB = bestDays(B.id, [key]), nD = HIST_DAYS().length;
        const routeHist = hA + hB > 0 ? ` Over the last ${nD} days, ${A.name} gave the most on this route on ${hA} days and ${B.name} on ${hB}.` : "";
        const amtRows = amts.map((amt2) => {
          const ga = at(a, amt2), gb = at(b, amt2), w = win(ga, gb);
          return `<tr><th scope="row">${esc(plain(R.money(amt2, s.currency, 0)))}</th><td class="num${w === A ? " top" : ""}">${esc(plain(R.money(ga, r.currency)))}</td><td class="num${w === B ? " top" : ""}">${esc(plain(R.money(gb, r.currency)))}</td><td>${w ? esc(w.name) : "About the same"}</td></tr>`;
        }).join("");
        const faqs = [
          [`Which is cheaper, ${A.name} or ${B.name}, for ${amtSym} to ${r.name} today?`, `${verdict}${routeHist} The answer can change with the amount and the day, so check before each transfer.`],
          [`What fees do ${A.name} and ${B.name} charge from ${s.label} to ${r.name}?`, `${A.name}: ${R.feeStr(a.q, s.currency)}. ${B.name}: ${R.feeStr(b.q, s.currency)}. Fees are only part of the price; the exchange rate is the other part.`],
          [`How fast do ${A.name} and ${B.name} deliver to ${r.name}?`, `${A.name}: ${delivery(a)}. ${B.name}: ${delivery(b)}. Delivery times are the provider's own estimate; trust the time on their screen.`]
        ];
        const trail = [[config.siteName, ""], [`${A.name} vs ${B.name}`, vsPath(A, B)], [`${s.label} to ${r.name}`, rel]];
        const title = fitTitle([
          `${A.name} vs ${B.name}: ${s.label} to ${r.name} (${MONTH_SHORT})`,
          `${A.name} vs ${B.name} on ${s.label} to ${r.name}: who delivers more?`,
          `${A.name} vs ${B.name}: ${s.label} to ${r.name} comparison`,
          `${A.name} vs ${B.name} to ${r.name}: which delivers more?`
        ]);
        const description = fitDescription([
          `${verdict} Compare fees, rates, delivery and payout for this route.`,
          `${A.name} vs ${B.name} on ${s.label} to ${r.name}: what arrives for ${amtSym}, fees, rates and delivery, checked ${dateLong}.`,
          `${A.name} vs ${B.name} for ${amtSym} to ${r.name}, compared on what arrives after fees and the exchange-rate margin.`
        ]);
        const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(A.name)} vs ${esc(B.name)} on ${esc(s.label)} to ${esc(r.name)}: which delivers more?</h1>
<p class="lede"><strong>${esc(verdict)}</strong>${esc(routeHist)}</p>
<div class="vs-cards">${[A, B].map((P) => { const x = P === A ? a : b; return `<div class="vs-card"><h2 class="with-badge">${R.badge(P, "b-md")}${esc(P.name)}</h2><dl>
<div><dt>For ${esc(amtSym)} they get</dt><dd>${esc(plain(R.money(x.gets, r.currency)))}</dd></div>
<div><dt>Fee</dt><dd>${esc(R.feeStr(x.q, s.currency))}</dd></div>
<div><dt>Rating</dt><dd>${ratingLine(P)}</dd></div></dl>
<a class="btn" href="${esc(hrefFor(prefix)(P, "compare-route"))}" target="_blank" rel="sponsored nofollow noopener">Go to ${esc(P.name)}</a> <a href="${link(prefix, provPath(P))}">Full review</a></div>`; }).join("")}</div>
<h2 id="by-amount">Who wins by amount</h2>
<div class="table-wrap"><table class="rates-table">
<caption>What arrives in ${esc(r.name)}, ${esc(dateLong)}</caption>
<thead><tr><th scope="col">You pay in total</th><th scope="col" class="num">${esc(A.name)}</th><th scope="col" class="num">${esc(B.name)}</th><th scope="col">Winner</th></tr></thead>
<tbody>${amtRows}</tbody>
</table></div>
<h2>Fees, rates and delivery</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col"></th><th scope="col">${esc(A.name)}</th><th scope="col">${esc(B.name)}</th></tr></thead>
<tbody>
<tr><th scope="row">Fee for ${esc(amtSym)}</th><td>${esc(R.feeStr(a.q, s.currency))}</td><td>${esc(R.feeStr(b.q, s.currency))}</td></tr>
<tr><th scope="row">Exchange rate</th><td class="num">${R.rateStr(a.ev.rate)}</td><td class="num">${R.rateStr(b.ev.rate)}</td></tr>
<tr><th scope="row">Ways to receive</th><td>${esc(payout(a))}</td><td>${esc(payout(b))}</td></tr>
<tr><th scope="row">Typical delivery</th><td>${esc(delivery(a))}</td><td>${esc(delivery(b))}</td></tr>
<tr><th scope="row">Trustpilot</th><td>${ratingLine(A)}</td><td>${ratingLine(B)}</td></tr>
</tbody></table></div>
<p class="note">Amounts are what arrives for each transfer, after the fee and exchange-rate margin, on quotes checked ${esc(dateLong)}. The higher figure in each row is in bold. Other services may beat both: <a href="${link(prefix, corridorPath(s, r))}">see the full ranking for ${esc(s.label)} to ${esc(r.name)}</a>.</p>
<h2>Questions</h2>
${faqBlock(faqs)}
</div></div></section>`;
        // Near-duplicates of the route and head-to-head pages: live and linked for visitors, kept out of
        // search ("noindex, follow", self canonical) and out of the sitemap.
        write(rel + "index.html", page({ prefix, canonical: rel, noindex: "follow", og: "home", title, description, jsonld: [faqLd(faqs), crumbs(trail)], body }));
      }
    }
  }
}

// Exchange-rate index: every pair grouped by the sending country.
function writeRatesIndex() {
  const rel = "rates/", prefix = "../";
  const trail = [[config.siteName, ""], ["Exchange rates", rel]];
  const groups = [];
  for (const s of corridors.senders) {
    const pairs = ratePairs.filter((x) => x.s.id === s.id);
    if (!pairs.length) continue;
    const rows = pairs.map(({ s: ss, r }) => {
      const ctx = routeContext(ss, r, prefix, config.defaultAmounts[ss.currency]);
      if (!ctx.mid) return null;
      const sum = historySummary(ctx.hist, { mid: ctx.mid });
      const ch = sum.lines.find((l) => l.id === "change7");
      return { rel: ratePath(ss, r), label: `${ss.currency} to ${r.currency}`, mid: ctx.mid, change: ch ? ch.change : null };
    }).filter(Boolean);
    if (rows.length) groups.push({ s, rows });
  }
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>Exchange rates today</h1>
<p class="lede">The mid-market rate for every currency pair SendFair covers, with the 7-day change. A pair links to its converter, its 30-day history and the service that delivers the most for your amount. Rates checked ${esc(dateLong)}.</p>
${groups.map((g) => `<h2>From ${esc(g.s.short)}</h2><div class="table-wrap"><table class="rates-table"><thead><tr><th scope="col">Pair</th><th scope="col" class="num">Today</th><th scope="col" class="num">7-day change</th></tr></thead><tbody>${g.rows.map((row) => `<tr><th scope="row"><a href="${link(prefix, row.rel)}">${esc(row.label)}</a></th><td class="num">${esc(R.rateStr(row.mid))}</td><td class="num">${row.change == null ? "—" : `${row.change >= 0 ? "+" : ""}${row.change.toFixed(1)}%`}</td></tr>`).join("")}</tbody></table></div>`).join("")}
<p class="note">The 7-day change compares today's mid-market rate with the latest check on or before seven days ago. A dash means we do not have a full week of checks yet.</p>
</div></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "home", title: `Exchange rates today: every currency pair | ${config.siteName}`, description: "Today's mid-market rate for every currency pair SendFair covers, with the 7-day change and a link to the converter, history and best service.", jsonld: [crumbs(trail)], body }));
  urls.push(rel);
}

// Exchange-rate pages: "GBP to KES today" with a converter, for every sending and receiving currency.
for (const { s, r } of ratePairs) {
  const rel = ratePath(s, r), prefix = "../../";
  const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]);
  if (!ctx.mid) continue;
  const fresh = ctx.rows.filter((x) => !x.stale);
  const sCur = CURNAME[s.currency] || s.currency, rCur = CURNAME[r.currency] || r.currency;
  const amts = [...new Set([1, ...(STEP_AMOUNTS[s.currency] || []), 5000, 10000])].sort((a, b) => a - b);
  // Several sending countries can share a currency pair; the page has data if any of them does.
  const pairHasData = fresh.length > 0;
  const bestAt = (a) => { let b = null; for (const x of fresh) { const ev = R.evaluate(x.q, a); if (ev && (!b || ev.gets > b.gets)) b = { gets: ev.gets, p: x.p }; } return b; };
  const trail = [[config.siteName, ""], [`${s.currency} to ${r.currency}`, rel]];
  const faqs = [
    [`What is the ${s.currency} to ${r.currency} rate today?`, `The mid-market rate is 1 ${s.currency} = ${R.rateStr(ctx.mid)} ${r.currency} (${dateLong}). Transfer services pay a little less after their margin and fee; the table shows what arrives with the best service we checked.`],
    ...(STEP_AMOUNTS[s.currency] || []).slice(0, 3).map((a) => [`How much is ${plain(R.money(a, s.currency, 0))} in ${rCur}?`, `At the mid-market rate, ${plain(R.money(a * ctx.mid, r.currency))}.${bestAt(a) ? ` Sent from ${s.short} to ${r.name} today, the most that arrives is ${plain(R.money(bestAt(a).gets, r.currency))} with ${bestAt(a).p.name}.` : ""}`]),
    [`Why is the rate I get lower than the mid-market rate?`, `Transfer services add a margin to the mid-market rate and may charge a fee. The difference is their price, which is why SendFair ranks services by the amount that actually arrives.`]
  ];
  const histDays = Object.keys(history.days || {}).sort();
  const histSummary = historySummary(ctx.hist, { mid: ctx.mid });
  const historyBlock = histSummary.lines.length ? `<div class="facts">${histSummary.lines.map((l) => l.id === "change7" ? `<div><span class="k">Today vs 7 days ago</span><span class="v">${l.change >= 0 ? "+" : ""}${l.change.toFixed(1)}%</span></div>` : l.id === "best30" ? `<div><span class="k">Best day in the last 30 days</span><span class="v">${new Date(l.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} (${esc(plain(R.money(l.amount, r.currency)))}${l.sent ? ` for ${esc(s.currency)} ${Number(l.sent).toLocaleString("en")}` : ""})</span></div>` : l.id === "range30" ? `<div><span class="k">Mid-market range, last 30 days</span><span class="v">${R.rateStr(l.low)}–${R.rateStr(l.high)}</span></div>` : "").join("")}</div>` : "";
  const rateLd = { "@context": "https://schema.org", "@type": "ExchangeRateSpecification", currency: s.currency, currentExchangeRate: { "@type": "UnitPriceSpecification", price: +ctx.mid.toPrecision(6), priceCurrency: r.currency, unitText: `1 ${s.currency}`, validFrom: midmarket.updatedAt || quotesFile.updatedAt } };
  const dsLd = { "@context": "https://schema.org", "@type": "Dataset", name: `${s.currency} to ${r.currency} mid-market rate history`, description: `Daily ${s.currency} to ${r.currency} mid-market exchange rate recorded by SendFair, with the amount the best money transfer service delivered from ${s.name} to ${r.name} on each day it was checked.`, url: `${site}/${rel}`, isAccessibleForFree: true, variableMeasured: `${s.currency}/${r.currency} mid-market rate`, temporalCoverage: histDays.length ? `${histDays[0]}/${histDays[histDays.length - 1]}` : String(midmarket.updatedAt || "").slice(0, 10), creator: { "@type": "Organization", name: config.siteName, url: site + "/" }, license: "https://creativecommons.org/licenses/by/4.0/" };
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(s.currency)} to ${esc(r.currency)} today: 1 ${esc(s.currency)} = ${R.rateStr(ctx.mid)} ${esc(r.currency)}</h1>
<p class="lede">The mid-market rate for ${esc(sCur)} to ${esc(rCur)}${pairHasData ? `, and what actually arrives in ${esc(r.name)} when you send money from ${esc(s.short)} with the best service we checked on ${esc(dateLong)}` : `. No transfer service publishes online prices from ${esc(s.short)} to ${esc(r.name)} yet`}.</p>
${historyBlock}
<div class="converter" id="sf-conv" data-mid="${ctx.mid}" data-from="${s.currency}" data-to="${r.currency}">
  <label>Amount in ${esc(s.currency)} <input type="number" inputmode="decimal" min="0" step="any" value="${config.defaultAmounts[s.currency]}" id="sf-conv-in"></label>
  <div class="conv-out"><span class="k">At the mid-market rate</span><span class="v num" id="sf-conv-mid">${esc(plain(R.money(config.defaultAmounts[s.currency] * ctx.mid, r.currency)))}</span></div>
  <a class="btn" href="${link(prefix, corridorPath(s, r))}">See what arrives with each service</a>
</div>
<h2>What arrives in ${esc(r.name)} today</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">You pay in total</th><th scope="col" class="num">At mid-market</th><th scope="col" class="num">Best service gives</th><th scope="col">Service</th></tr></thead>
<tbody>${amts.map((a) => { const b = bestAt(a); return `<tr><th scope="row">${esc(plain(R.money(a, s.currency, a < 10 ? 2 : 0)))}</th><td class="num">${esc(plain(R.money(a * ctx.mid, r.currency)))}</td><td class="num top">${b ? esc(plain(R.money(b.gets, r.currency))) : "–"}</td><td>${b ? esc(b.p.name) : "No online prices"}</td></tr>`; }).join("")}</tbody>
</table></div>
<p class="note">"Best service gives" is for sending from ${esc(s.short)}, after fees and margins, using rates checked for ${esc(plain(R.money(ctx.amount, s.currency, 0)))}. For 1 ${esc(s.currency)}, a fixed fee can outweigh the transfer.</p>
<h2>${esc(s.currency)} to ${esc(r.currency)} rate history</h2>
${histChart(ctx)}
<h2>Mid-market rate vs the rate you get</h2>
<p>The mid-market rate above is the midpoint between what banks pay to buy and sell ${esc(rCur)} on the currency market. No transfer service gives exactly this rate for long: each adds a margin, and some also charge a fee. A service advertising "zero fees" can still cost more than one with a small fee, if its rate is lower. That is why SendFair ranks services by the amount that actually arrives in ${esc(r.name)}.</p>
<p>${s.region === "gulf" ? `The ${esc(sCur.replace(/s$/, ""))} is pegged to the US dollar, so day-to-day moves come from the ${esc(rCur.replace(/s$/, ""))} itself.` : `Both currencies float, so the rate moves through the day with the markets.`} Our copy of the mid-market rate is refreshed every few hours; service rates are updated through the day, so compare on the day you send.</p>
<p class="note">If this transfer is for a house, <a href="${link(prefix, `cost-to-build/${r.id}/`)}">see what it costs to build in ${esc(r.name)}</a>. SendFair compares transfer rates and house-build costs.</p>
<h2>Questions</h2>
${faqBlock(faqs)}
<h2>Send money from ${esc(s.short)} to ${esc(r.name)}</h2>
<p><a class="btn" href="${link(prefix, corridorPath(s, r))}">Compare all services for ${esc(s.label)} to ${esc(r.name)}</a></p>
</div></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: slug(s, r), noindex: !pairHasData,
    title: fitTitle([`${s.currency} to ${r.currency} today: 1 ${s.currency} = ${R.rateStr(ctx.mid)} ${r.currency} | ${config.siteName}`, `${s.currency} to ${r.currency} rate today & best service | ${config.siteName}`], 62),
    description: `${s.currency} to ${r.currency} today: 1 ${s.currency} = ${R.rateStr(ctx.mid)} ${r.currency}, the 30-day range and which service delivers the most for your amount after fees. Checked ${dateLong}.`,
    jsonld: [faqLd(faqs), crumbs(trail), rateLd, dsLd],
    alternates: hasFrRatePage(s, r) ? [{ lang: "en", href: `${site}/${rel}` }, { lang: "fr", href: `${site}/${frRateRel(s, r)}` }, { lang: "x-default", href: `${site}/${rel}` }] : [],
    body }));
  if (pairHasData) urls.push(rel);
}

writeRatesIndex();
if (!PRUNE.monthlyGuides) writeMonthlyGuides();

// Monthly "best way to send" guides for the busiest routes. Stable URL, month in the title, rebuilt
// with every data update from today's ranking and this month's daily history (data/history.json).
function monthlyGuideOk(s, r) { return routeContext(s, r, "", config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale).length >= 2; }
function writeMonthlyGuides() {
  const monthName = new Date(NOW).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const monthKey = new Date(NOW).toISOString().slice(0, 7);
  const made = [];
  for (const key of config.priorityRoutes || []) {
    const [sid, rid] = key.split("-");
    const s = senderById[sid], r = receiverById[rid];
    if (!s || !r) continue;
    const rel = `guides/best-way-to-send-money/${s.id}-to-${r.id}/`, prefix = "../../../";
    const amount = config.defaultAmounts[s.currency];
    const ctx = routeContext(s, r, prefix, amount);
    const fresh = ctx.rows.filter((x) => !x.stale);
    if (!monthlyGuideOk(s, r)) continue;
    const top = fresh[0], last = fresh[fresh.length - 1];
    const days = Object.entries(history.days || {}).filter(([d, v]) => d.startsWith(monthKey) && v[key] && v[key].best).sort(([a], [b]) => a.localeCompare(b));
    const wins = {};
    for (const [, v] of days) for (const id of v[key].by || []) wins[id] = (wins[id] || 0) + 1;
    const winList = Object.entries(wins).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${(providers[id] || { name: id }).name} (${n} of ${days.length} days)`);
    const mids = days.map(([, v]) => v[key].mid).filter((x) => x > 0);
    const lo = mids.length ? Math.min(...mids) : null, hi = mids.length ? Math.max(...mids) : null;
    const move = mids.length > 1 ? (mids[mids.length - 1] - mids[0]) / mids[0] * 100 : null;
    const amt = plain(R.money(amount, s.currency, 0));
    const gap = top.gets - last.gets;
    const answer = `Right now ${top.p.name} gives the most: ${amt} arrives as ${plain(R.money(top.gets, r.currency))} after fees and the exchange-rate margin. The lowest of the ${fresh.length} services we checked gives ${plain(R.money(last.gets, r.currency))}, so choosing well is worth about ${plain(R.money(gap, r.currency))} on this transfer.`;
    const monthLine = days.length >= 3
      ? `So far in ${monthName} (${days.length} days recorded), the best service most often was ${joinList(winList)}. The mid-market rate ranged from ${R.rateStr(lo)} to ${R.rateStr(hi)} ${r.currency} per ${s.currency}${move != null ? `, ${move >= 0 ? "up" : "down"} ${Math.abs(move).toFixed(1)}% since the start of the month` : ""}.`
      : `We have only just started recording ${monthName}; the month's summary fills in as the days pass.`;
    const faqs = [
      [`What is the best way to send money from ${s.short} to ${r.name} in ${monthName}?`, answer],
      [`Which service was best most often this month?`, days.length >= 3 ? `${joinList(winList)}. The best service changes from day to day, so compare on the day you send.` : `Not enough days recorded yet this month.`],
      [`Is the cheapest fee the best deal?`, `Not always. A service with no fee can still give less if its exchange rate is lower. SendFair ranks by the amount that actually arrives in ${r.name}.`],
      [`How do I get told when the rate is good?`, `Set a free rate alert on SendFair for ${s.currency} to ${r.currency}. You get a free email every Monday with the best service for your route, or one email when your target rate is reached.`]
    ];
    const trail = [[config.siteName, ""], ["Guides", "guides/"], [`${capFirst(s.short)} to ${r.name}`, rel]];
    const rowsHtml = fresh.slice(0, 6).map((x, i) => `<tr><th scope="row">${i + 1}. ${esc(x.p.name)}</th><td class="num${i === 0 ? " top" : ""}">${esc(plain(R.money(x.gets, r.currency)))}</td><td class="num">${x.ev.fee < 0.005 ? "No fee" : esc(plain(R.money(x.ev.fee, s.currency, 2)))}</td><td class="num">${esc(R.rateStr(x.ev.rate))}</td></tr>`).join("");
    const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav(prefix, trail)}
<h1>Best way to send money from ${esc(s.short)} to ${esc(r.name)} (${esc(monthName)})</h1>
<p class="lede"><strong>${esc(answer)}</strong> Checked ${esc(dateLong)}.</p>
<div class="table-wrap"><table class="rates-table"><caption>${esc(amt)} from ${esc(s.short)} to ${esc(r.name)}, best first</caption><thead><tr><th scope="col">Service</th><th scope="col" class="num">Arrives (${esc(r.currency)})</th><th scope="col" class="num">Fee</th><th scope="col" class="num">Rate</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<p><a class="btn" href="${link(prefix, corridorPath(s, r))}">Compare your own amount</a> <a class="btn btn-ghost" href="${config.newsletterFormAction ? "#weekly" : `${link(prefix, "")}#alerts`}">Get the free weekly rate email</a></p>
<h2>${esc(monthName)} so far</h2>
<p>${esc(monthLine)}</p>
<h2>Five ways to get more to arrive</h2>
<ol>
<li>Compare on the day you send. The best service on this route changes often.</li>
<li>Look at what arrives, not the fee. A "no fee" offer can hide a weaker exchange rate.</li>
<li>Check first-transfer offers, but compare the second transfer too: that is the price you'll keep paying.</li>
<li>Choose how it's paid out. Mobile money, bank deposit and cash pickup can be priced differently.</li>
<li>Around public holidays, send a few days early: banks and agents can be slower.</li>
</ol>
${weeklyForm(s, r, prefix)}
<h2>Sending for a house or a trip?</h2>
<p><a href="${link(prefix, `cost-to-build/${r.id}/`)}">Price a house in ${esc(r.name)}</a>${hasFlyPage(r) ? ` · <a href="${link(prefix, flyPath(r))}">Flights home to ${esc(r.name)}</a>` : ""} · <a href="${link(prefix, "cost-to-build/stage-payments/")}">Plan payments to your builder</a></p>
<h2>Questions</h2>
${faqBlock(faqs)}
</article></div></section>`;
    write(rel + "index.html", page({
      prefix, canonical: rel, og: slug(s, r),
      title: fitTitle([`Best way to send money from ${s.short} to ${r.name} (${monthName})`, `Send money from ${s.short} to ${r.name} (${monthName})`, `${capFirst(s.short)} to ${r.name}: best service (${monthName})`], 60) + ` | ${config.siteName}`,
      description: `${answer}`.slice(0, 158),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body
    }));
    urls.push(rel);
    made.push([s, r, rel]);
  }
  if (made.length) {
    const rel = "guides/best-way-to-send-money/";
    write(rel + "index.html", page({
      prefix: "../../", canonical: rel, rank: false, og: "home",
      title: `Best way to send money to Africa (${monthName}) | ${config.siteName}`,
      description: `Monthly guides for the busiest routes: which service gives the most this month, how the rate moved, and how to get more to arrive.`,
      jsonld: [crumbs([[config.siteName, ""], ["Guides", "guides/"], ["Best way to send money", rel]])],
      body: `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../", [[config.siteName, ""], ["Guides", "guides/"], ["Best way to send money", rel]])}
<h1>Best way to send money to Africa (${esc(monthName)})</h1>
<p class="lede">One guide per busy route, rebuilt every time the rates are checked.</p>
<p>Each guide names the service that delivered the most money on that route this month, shows how the exchange rate moved, and explains how to get more to arrive. Services are ranked only by the amount your family receives after the fee and the exchange-rate margin, never by commission. First-transfer offers are left out because they apply only once. See <a href="${link("../../", "methodology/")}">how we rank</a> for the full method.</p>
<h2>Pick your route</h2>
<ul class="route-links big">${made.map(([s, r, u]) => `<li><a href="${link("../../", u)}">${esc(capFirst(s.short))} to ${esc(r.name)}</a></li>`).join("")}</ul>
</article></div></section>`
    }));
    urls.push(rel);
  }
}

// Question pages from data/questions.json: only live entries with data at build time.
const questionsWithData = questions.filter((q) => q.status !== "live" || questionHasData(q));
const questionDeps = { config, corridors, buildCosts, midmarket, quotes: quotesFile, providers, feed: wiseFeedData.routes, feedFile: wiseFeedData, now: NOW, site, questions: questionsWithData, qcOpen: QC_ON };
if (!PRUNE.questions) for (const q of questions) {
  if (q.status !== "live") continue;
  const data = questionPage(q, questionDeps);
  if (!data) { console.log(`Question skipped (no data): ${q.slug}`); continue; }
  write(data.canonical + "index.html", page({ prefix: data.prefix, canonical: data.canonical, title: data.title, description: data.description, jsonld: data.jsonld, body: data.body }));
  urls.push(data.canonical);
}
const questionsIdx = PRUNE.questions ? { liveCount: 0 } : questionsIndex(questionsWithData, questionDeps);
if (!PRUNE.questions) write("questions/index.html", page({ prefix: "../", canonical: "questions/", title: questionsIdx.title, description: questionsIdx.description, jsonld: questionsIdx.jsonld, noindex: questionsIdx.noindex, body: questionsIdx.body }));
if (questionsIdx.liveCount) urls.push("questions/");

// Gulf guide: every Gulf route at a glance, and how the ways of sending compare (exchange houses, banks, wallets, apps, cash networks).
if (gulfSenders.length) {
  const rel = GULF_GUIDE, prefix = "../";
  const grid = gulfSenders.map((s) => ({ s, cells: corridors.receivers.map((r) => { const ctx = routeContext(s, r, prefix, config.defaultAmounts[s.currency]); return { r, ctx, top: ctx.rows.find((x) => !x.stale), lead: R.leaders(ctx.rows) }; }) }));
  // Cost against the mid-market rate for every fresh quote on a Gulf route, grouped by kind of service.
  const byType = {};
  for (const g of grid) for (const c of g.cells) for (const x of c.ctx.rows) {
    if (x.stale || x.cost == null) continue;
    const t = x.p.type || "app";
    (byType[t] = byType[t] || []).push({ cost: Math.max(0, x.cost), p: x.p, s: g.s, r: c.r, gets: x.gets });
  }
  const median = (a) => { const v = a.map((x) => x.cost).sort((m, n) => m - n); const h = Math.floor(v.length / 2); return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
  const pct = (v) => (v * 100).toFixed(1) + "%";
  const gulfProv = Object.values(providers).filter((p) => (p.sendsFrom || []).some((id) => gulfSenders.some((x) => x.id === id)));
  const named = (t) => joinList(gulfProv.filter((p) => (p.type || "app") === t).map((p) => `${p.name} (${joinList(p.sendsFrom.filter((id) => gulfSenders.some((x) => x.id === id)).map((id) => corridors.senders.find((x) => x.id === id).label))})`));
  const ways = [
    ["exchange", "The counter most workers know: a licensed money exchange with branches in malls and labour areas, and usually an app too.", "Cash at the branch, or bank transfer and debit card in the app", "Bank, mobile money or cash pickup, through partners in Africa", "Ask for the total that arrives, not just the rate on the board. The rate at the counter and in the same company's app can differ."],
    ["bank", "The remittance arm of a bank, with its own centres and app.", "From your bank account, or cash at a remittance centre", "Bank deposit, mobile money or cash pickup, depending on the country", "You must register first. Some destinations go by SWIFT, which can take days and add charges on the receiving side."],
    ["wallet", "A phone wallet that can hold your salary and send it abroad through partner networks.", "From the wallet balance, often where the salary is paid", "Usually through Western Union, MoneyGram or similar partners: mobile money, bank or cash", "The partner network sets the rate, so the same wallet can be good to one country and poor to another."],
    ["app", "Online services built for sending money abroad, licensed in the Gulf country you send from.", "Local debit card or bank transfer", "Mobile money such as M-Pesa and MTN MoMo, or a bank account", "Each app works only from certain Gulf countries, and checks your ID on your phone before the first transfer."],
    ["network", "Western Union and MoneyGram, offered through exchange houses, banks and some apps.", "Cash at an agent, or online", "Cash pickup almost anywhere, plus mobile money and bank", "Handy when your family needs cash in a small town. Compare their fee and rate with the others first."]
  ];
  const costCell = (t) => { const a = byType[t] || []; if (!a.length) return "Being checked"; const best = a.reduce((m, x) => (x.cost < m.cost ? x : m)); return `${pct(median(a))} typical, from ${pct(best.cost)} (${esc(best.p.name)}, ${esc(best.s.label)} to ${esc(best.r.name)}); ${a.length} quote${a.length > 1 ? "s" : ""}`; };
  const ranked = Object.keys(byType).filter((t) => byType[t].length >= 2).sort((a, b) => median(byType[a]) - median(byType[b]));
  const cheapest = ranked.length ? `On the Gulf routes we checked on ${dateLong}, ${METHOD[ranked[0]].short.toLowerCase()} cost least, typically ${pct(median(byType[ranked[0]]))} of what you send against the mid-market rate${ranked.length > 1 ? `, and ${METHOD[ranked[ranked.length - 1]].short.toLowerCase()} the most (${pct(median(byType[ranked[ranked.length - 1]]))})` : ""}. The best single service still varies by route and amount, so open your route to compare.` : "We are checking rates on the Gulf routes now. Until the figures are in, the table below shows how each way of sending works.";
  const faqs = [
    ["What is the cheapest way to send money from the Gulf to Africa?", cheapest],
    ["Is hawala legal in the Gulf?", "Only registered or licensed providers may move money for others. In the UAE, hawala providers must hold a certificate from the Central Bank, and operating without one can bring fines and prison. Informal agents give no receipt and no refund if the money doesn't arrive, which is why we don't list them."],
    ["Do I pay tax on money I send home from the Gulf?", "No Gulf state taxes the money you send. VAT is added to the transfer fee in the UAE (5%), Oman (5%), Bahrain (10%) and Saudi Arabia (15%); Qatar and Kuwait have no VAT. The fees on SendFair include it."],
    ["What ID do I need to send money from the Gulf?", `Your residence ID: ${joinList(gulfSenders.map((x) => `${x.idDoc} in ${x.short}`))}. Apps check it on your phone; exchange houses and bank remittance centres check it at the counter.`],
    ["Can I send from the Gulf straight to M-Pesa or MTN Mobile Money?", "Yes. Most exchange houses, wallets and apps that serve Kenya, Uganda, Ghana and Zambia pay straight into mobile money wallets. Choose \"Mobile money\" on a route page to compare only those services."]
  ];
  const trail = [[config.siteName, ""], ["Sending from the Gulf", rel]];
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>Sending money from the Gulf to Africa: every way compared</h1>
<p class="lede">Exchange houses, bank remittance services, mobile wallets, transfer apps and cash networks, from ${esc(joinList(gulfSenders.map((x) => x.short)))} to ${esc(joinList(corridors.receivers.map((r) => r.name)))}. Ranked by what your family receives, checked by hand.</p>
<h2 id="best">Today's best from each Gulf country</h2>
<div class="table-wrap"><table class="rates-table gulf-grid">
<thead><tr><th scope="col">From</th>${corridors.receivers.map((r) => `<th scope="col" class="num">${esc(r.name)}</th>`).join("")}</tr></thead>
<tbody>${grid.map((g) => `<tr><th scope="row">${esc(g.s.label)}<span class="sub">${esc(plain(R.money(config.defaultAmounts[g.s.currency], g.s.currency, 0)))}</span></th>${g.cells.map((c) => `<td class="num"><a href="${link(prefix, corridorPath(g.s, c.r))}">${c.top ? `${esc(plain(R.money(c.top.gets, c.r.currency)))}<span class="sub">${esc(c.lead.length > 1 ? c.lead.length + "-way tie" : c.top.p.name)}</span>` : `${c.ctx.anyQuotes ? "Being rechecked" : "Apps only"}<span class="sub">${esc(g.s.currency)} to ${esc(c.r.currency)}</span>`}</a></td>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="note">Most that arrives for the amount shown, after fees (including VAT) and exchange-rate margins. Tap a cell to compare every service on that route.</p>
<h2 id="ways">How the ways of sending compare</h2>
<p>${esc(cheapest)}</p>
<div class="ways">${ways.map(([t, what, pay, arrive, watch]) => `<div class="way"><h3>${esc(METHOD[t].short)}</h3><p>${esc(what)}</p><dl>
<div><dt>On SendFair</dt><dd>${esc(named(t) || "–")}</dd></div>
<div><dt>You pay by</dt><dd>${esc(pay)}</dd></div>
<div><dt>It arrives as</dt><dd>${esc(arrive)}</dd></div>
<div><dt>Cost vs mid-market today</dt><dd>${costCell(t)}</dd></div>
<div><dt>Watch out for</dt><dd>${esc(watch)}</dd></div></dl></div>`).join("")}
<div class="way way-warn"><h3>Hawala and informal agents</h3><p>A trusted person takes your cash and a contact back home pays your family. It can look cheap, but there is no receipt, no refund and no protection if the money goes missing, and running it without a licence is illegal in the Gulf. We don't compare it, and we don't recommend it.</p></div>
</div>
<p class="note">"Cost vs mid-market" is the share of your money lost to the fee and the exchange-rate margin together, across the fresh quotes we checked on all Gulf routes for a typical amount. "Typical" is the middle quote.</p>
<h2 id="where">Which services work from which country</h2>
<div class="table-wrap"><table class="rates-table">
<thead><tr><th scope="col">Service</th><th scope="col">Kind</th>${gulfSenders.map((x) => `<th scope="col">${esc(x.label)}</th>`).join("")}</tr></thead>
<tbody>${Object.keys(METHOD).flatMap((t) => gulfProv.filter((p) => (p.type || "app") === t)).map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${esc(METHOD[p.type || "app"].name)}</td>${gulfSenders.map((x) => `<td>${(p.sendsFrom || []).includes(x.id) ? "✓" : ""}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>
<p class="note">From each service's published list of sending countries. Not every service pays out in every African country; route pages show only the ones we found when checking. Know a service we should add? Email <span class="email">${esc(config.contactEmail)}</span>.</p>
<h2 id="tips">Good to know</h2>
<ul class="tips">${[...TIPS_FROM.gulf, "If your salary is paid onto a wage card or wallet, check whether it can send abroad directly. It saves withdrawing cash and paying again at the counter.", "Exchange houses set daily limits per person. For a large amount, an app or bank transfer to a bank account is usually simpler."].map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
<h2 id="faq">Questions</h2>
${faqBlock(faqs)}
<h2>Every Gulf route</h2>
${gulfSenders.map((x) => `<h3>From ${esc(x.short)}</h3><ul class="route-links">${corridors.receivers.map((r) => `<li><a href="${link(prefix, corridorPath(x, r))}">${esc(x.label)} to ${esc(r.name)}</a></li>`).join("")}</ul>`).join("")}
</div></div></section>`;
  write(rel + "index.html", page({ prefix, canonical: rel, og: "gulf",
    title: `Send money from the Gulf to Africa: every way compared`,
    description: `Compare ways to send money from the UAE, Saudi Arabia, Qatar, Kuwait, Bahrain and Oman to Africa: exchange houses, bank remittance services, wallets, apps and cash networks, ranked by what arrives.`,
    jsonld: [faqLd(faqs), crumbs(trail)], body }));
  urls.push(rel);
}

// Trust pages
const hasAffiliate = Object.values(providers).some((p) => p.affiliateUrl);
const hasAds = !!config.adsenseClient;
const today = new Date(NOW).toISOString().slice(0, 10);
const privacyItems = [
  `<li><strong>Your comparison choices.</strong> Your route, amount and payout choice are saved only in your own browser so the tool remembers them. They are not sent to us.</li>`,
  `<li><strong>Correction form.</strong> If you send a correction, we store the route or country, the amount, the payout method, your note and an optional email, so we can recheck the figure. We keep a one-way hash of your connection for two days to limit repeats. The note is not shown on the site.</li>`,
  `<li><strong>Weekly rate email.</strong> If you sign up for the free weekly rate email, we store your email address, the route and the amount you send, so we can email you every Monday with the best service for that route. We send a confirmation email first and nothing else until you confirm. Every weekly email has a link to stop them; stopping deletes your address. A sign-up you never confirm is deleted after 7 days, and a confirmed one after 12 months without a sent email. Emails are sent through Cloudflare's email service.</li>`,
  config.newsletterFormAction ? `<li><strong>Newsletter.</strong> If our own weekly email is not available when you sign up, or your browser runs without JavaScript, your email address is sent to ${esc(config.emailProvider || "our email service")} instead, which stores it to send SendFair updates. You confirm the address first, and every message has an unsubscribe link.</li>` : "",
  `<li><strong>Target rate alerts.</strong> If you set a target in the Rate alerts box, we store your email address, the route, the amount and your target, so we can email you when it is reached. We send one confirmation email first and nothing else. Each alert is deleted once it fires, when you click the remove link in any of our emails, or after 12 months. Emails are sent by our email provider. To limit misuse we keep a one-way scrambled code made from your connection for two days${config.turnstileSiteKey ? ", and the form uses Cloudflare Turnstile to check that a person, not a bot, is signing up" : ""}.</li>`,
  `<li><strong>WhatsApp rate bot.</strong> If you message our WhatsApp number, we keep a one-way hash of your number and the alerts you ask for (route, amount and target). While an alert is active we also keep the number itself, because Meta needs it to deliver that message; sending "stop" deletes the number and the alerts. We reply only to messages you send, inside WhatsApp's 24-hour service window, and never send marketing broadcasts.</li>`,
  config.reportsEnabled ? `<li><strong>Delivery-time reports.</strong> When you report how long a transfer took, we store the route, the service and the time range only. To stop repeated reports we keep a one-way hash made from your connection for two days; it cannot be turned back into your IP address.</li>` : "",
  config.trackClicks ? `<li><strong>Link clicks.</strong> We count how many times each "Go to" button is clicked on each route. The count is not linked to you.</li>` : "",
  config.impactScriptId ? `<li><strong>Affiliate tracking.</strong> If you accept optional cookies, our pages load a script from Impact, an affiliate network some providers use. It records when a page is viewed and when you follow a link to a provider, so the provider can credit us if you sign up. It does not change the ranking.</li>` : "",
  config.cfAnalyticsToken ? `<li><strong>Visit statistics.</strong> We use Cloudflare Web Analytics, which counts visits without cookies and without building a profile of you.</li>` : "",
  hasAds ? `<li><strong>Advertising.</strong> Some pages show ads from Google. Google's advertising script loads only after you accept optional cookies, so visitors in the UK and Europe are asked for consent before Google uses cookies for personalised ads. You can change your choice at any time from the Cookie settings link in the footer, and manage ads at adssettings.google.com.</li>` : "",
  hasAds ? `<li><strong>Google and other ad vendors.</strong> Third-party vendors, including Google, use cookies to serve ads based on a visitor's earlier visits to this website or other websites. Google's use of advertising cookies lets it and its partners serve ads to you based on your visits to this site and/or other sites on the internet. You can opt out of personalised advertising in <a href="https://adssettings.google.com/" rel="noopener" target="_blank">Google's Ads Settings</a>, and opt out of some other vendors' use of cookies for personalised advertising at <a href="https://www.aboutads.info/choices/" rel="noopener" target="_blank">aboutads.info</a> or <a href="https://www.youronlinechoices.eu/" rel="noopener" target="_blank">youronlinechoices.eu</a>. Read <a href="https://policies.google.com/technologies/partner-sites" rel="noopener" target="_blank">how Google uses information from sites that use its services</a>.</li>` : "",
  `<li><strong>Translation.</strong> If you choose a language from the Language button, the page is translated by Google Translate. Your browser then loads Google's translation script and sends the page's text to Google, and a cookie (googtrans) remembers your language. Nothing is sent to Google unless you choose a language.</li>`,
  `<li><strong>Search and saved guides on this device.</strong> Search words, saved guides and which guides you opened stay in this browser. They are not sent to SendFair.</li>`,
  `<li><strong>Page speed on this device.</strong> The browser can note how fast the last page felt. That note stays on the device. It is not a published traffic report, and it is not a 75th-percentile field measurement.</li>`,
  (config.ga4MeasurementId || config.gtmContainerId || config.clarityProjectId) ? `<li><strong>Analytics.</strong> Google Analytics counts visits and which pages and partner links are used. Visitors in the UK, the European Economic Area and Switzerland are asked first: there it loads only if you accept optional cookies. Elsewhere it is on by default, and you can turn it off with "Essential only" in the banner or from the Cookie settings link in the footer; that also removes its cookies. Without your acceptance it does not use Google signals or ad personalisation. Microsoft Clarity, which records how visitors move around the site, loads only if you accept optional cookies, wherever you are. None of these load while their IDs are blank. Our legal basis outside the UK and Europe is our legitimate interest in knowing how the site is used; you can object at any time as described above.</li>` : "",
  `<li><strong>Offline copies and logos.</strong> Your browser keeps a copy of the pages you open on SendFair so they still load without a connection; this stays on your device. Service logos are fetched by our server from each provider's public website, so your browser only ever connects to sendfair.africa for them.</li>`,
  `<li><strong>Hosting.</strong> The site is hosted by Cloudflare, which processes basic technical data (such as IP address) to deliver pages and protect against abuse.</li>`,
  `<li><strong>Quote Check (paid quote review).</strong> If you use <a href="${link("../", "quote-check/")}">Quote Check</a>, we store the files you upload, the country, town, house details, quote currency, your email address, and the line items extracted from the quote. We use them to read the quote, match it to our published prices, produce the report and email it to you. The file is processed by our AI extraction provider, the payment by our payment provider, and the report email by our email provider. We keep the payment reference, amount and status, but never your card details. Uploaded files, extracted data and reports are deleted ${QC.retentionDays} days after the report; payment records are kept for accounting and tax. Our legal bases are performance of the contract (producing the report you paid for), legitimate interests (preventing fraud and improving the service), and consent where the law requires it. For Kenya this is processed under the Data Protection Act 2019; for UK and European users, UK GDPR and GDPR apply. You can ask for a copy, correction or deletion through the contact page.</li>`
].filter(Boolean).join("");

const trust = {
  "about/": ["About SendFair", "Who runs SendFair, how the transfer comparison and the house-cost calculator work, and why the site is independent and free to use.", `
<h1>About SendFair</h1>
<p>Sending money home is one of the most regular bills in a diaspora household, and one of the least transparent. A transfer that says "zero fees" can still lose several percent in the exchange rate. A lot of that money is meant for a house, and a contractor's lump sum is just as hard to check.</p>
<p>SendFair does two things, side by side. It shows how much of a transfer actually lands at home, and it prices a simple house in the country you send to, line by line — materials, trade days, finish and the building permit. We cover the routes most used by Africans sending from the United States, the United Kingdom, Europe, Canada and Australia to ${esc(joinList(corridors.receivers.map((r) => r.name)))}.</p>
<h2>Cost to build a house back home</h2>
<p>The <a href="${link("../", "cost-to-build/")}">house calculator</a> prices the structure, the finish, the plot works and the building permit: cement, steel, blocks, roof sheets, windows, doors, floor and wall tiles, a framed ceiling, paint, kitchen cupboards, wardrobes, wiring, plumbing, a basin, a shower, a sink, a septic tank, a boundary wall, a gate, the trade days, and the permit fee published for that country. Materials use the same quantities everywhere. The permit keeps that country's own tariff. On each line you can switch to another published type, or to the ends of a published price range, and the total follows what you pick. Land and the contractor's fee are not included. Every line shows a quantity, so a round sum can be checked against receipts. Prices are refreshed monthly.</p>
<p>SendFair is run by ${esc(config.legalName || config.businessName || config.siteName)}${config.founderName ? `, founded by ${esc(config.founderName)}` : ""}, independently from Nairobi, Kenya. We are not owned by any transfer company.</p>
<h2>Who's behind SendFair</h2>
<p>${config.founderName ? `SendFair was founded by ${config.founderAuthor ? `<a href="${link("../", `guides/author/${config.founderAuthor}/`)}">${esc(config.founderName)}</a>` : esc(config.founderName)} to make the true cost of sending money home easy to compare. ` : ""}${esc(config.legalName || config.businessName || config.siteName)} runs the site, checks the rates and handles corrections.</p>
<h2>How the numbers are made</h2>
<p>Quotes for the big providers are checked automatically through the day from Wise's comparison data; ${handCheckedRoutes === 0 ? "every price is collected automatically" : `the rest are read by hand from each provider's own calculator or app, for a typical amount on each route`}. Every quote is saved with the time it was checked. Each row on a route page shows when it was checked, and quotes that are too old are marked or removed. The full method is on <a href="${link("../", "methodology/")}">How we rank</a>.</p>
<h2>Editorial independence</h2>
<p>Services are ranked only by how much your family receives. Some providers pay us a referral commission, but no provider can pay to appear, to rank higher or to have a quote removed, and services that pay us nothing are listed on the same terms. See <a href="${link("../", "disclosure/")}">how we make money</a>.</p>
<h2>Corrections</h2>
<p>If a figure here doesn't match what a provider shows you, tell us with the route, the amount and a screenshot if you can. We recheck it and fix the page, usually the same day.</p>
<h2>Contact</h2><p>Corrections, partnership enquiries and provider updates: <a href="${link("../", "contact/")}">the contact page</a>.</p>`],
  "methodology/": ["How we rank", "How SendFair builds each house-cost estimate line by line, ranks transfers by the amount that arrives, and where every price and quote comes from.", `
<h1>How we rank</h1>
<h2>What we collect</h2>
<ul><li>The exchange rate each provider quotes on each route, and the amount we checked it for.</li><li>The transfer fee: a fixed amount, a percentage, or both.</li><li>The ways the money can be received (mobile money, bank, cash pickup). Where a provider's rate differs by payout method, we record each one separately.</li><li>The typical delivery time and when we checked.</li></ul>
<p>Quotes come from two sources. For Wise, Remitly, Western Union, WorldRemit, MoneyGram and some others, rates and fees are checked automatically through the day from Wise's comparison data, which collects each provider's advertised rate and fee from their websites. We look for new data every hour, but a provider's figure only changes when Wise has collected a new one, so some rows are a few hours old. Those rows are marked "(auto)" and each one shows how old it is. ${handCheckedRoutes === 0 ? "No routes are checked by hand at the moment: every price comes from Wise's comparison data or from WorldRemit's own website." : `Other services are checked by hand from the provider's public calculator or app, busy routes every day and quieter ones at least every two days. A hand check made in the last 30 hours always takes priority over automatic data.`} Automatic rates far from the mid-market rate are held back as likely errors.</p>
<h2>How the amount received is calculated</h2>
<p>You enter the total you plan to pay. We take off the provider's fee and convert the rest at the provider's rate. Where the fee is a percentage, it is worked out on the amount sent.</p>
<p>Total cost is the gap between that and converting your full amount at the mid-market rate with no fee.</p>
<p>SendFair currently ranks transfers from the UK, the US, Canada, Australia and Europe. Gulf routes are not ranked yet. When they are added, fees will be recorded including any VAT charged on the transfer fee, because that is what you pay.</p>
<h2>Freshness</h2>
<ul><li>A quote older than ${staleH} hours is marked "Not rechecked today", ranks below fresh quotes, and never gets the "Most money home" label.</li><li>A quote older than ${hideH} hours is removed from the ranking until it is checked again.</li><li>Mid-market reference rates come from ExchangeRate-API's free service, which updates once a day. We refresh our copy every few hours.</li></ul>
<h2>What can differ on the provider's site</h2>
<ul><li>Rates move during the day.</li><li>Fees and rates can change with the amount, the payment method (bank transfer, debit or credit card) and the payout method. If you enter an amount far from the one we checked, we show a warning.</li><li>First-transfer promotions are excluded unless noted, because they apply only once.</li></ul>
<h2>Delivery times from senders</h2><p>Where at least three senders have reported how long a transfer took on a route in the last two months, we show the most common answer.</p>
<h2>Regional benchmark</h2>
<p>We show what the same transfer would deliver at ${config.regionalAverageCost.percent}% total cost, the ${esc(config.regionalAverageCost.label)}, from the <a href="https://remittanceprices.worldbank.org/" rel="noopener" target="_blank">World Bank's Remittance Prices Worldwide</a> report. The World Bank measures the same things we do — the fee, the exchange-rate margin and delivery speed — but quarterly, at fixed $200 and $500 amounts; we show the same comparison live, for whatever amount you type.</p>
<h2>Commissions never change the order</h2><p>Results are sorted only by the amount received. See <a href="${link("../", "disclosure/")}">how we make money</a>.</p>
<h2>The house estimate</h2>
<p>The <a href="${link("../", "cost-to-build/")}">cost to build a house</a> is a separate check. It is not a transfer rate. Quantities are for a simple rectangular house. Where a shop list publishes more than one type, the page lets you choose, and the total changes. A listed price is a published figure. A guide is scaled from another country's figure at the mid-market rate, or assumes how much a box, sheet or load covers. Land and the contractor's fee are left out of the receipt. A published whole-house band, where we have one, is shown beside the receipt and includes a contractor. A 10% contingency, a contractor margin where one is published, and the architect's fee can be shown under the receipt and stay out of it until you include them. Economy and luxury change the finish lines only. A steep or distant plot adds a planning allowance to sand and ballast, and a soil test is still required. The finish is in, and so are a septic tank, kitchen cupboards, a wardrobe in each bedroom, a boundary wall, a gate and the building permit published for that country. An architect's professional fee is not a permit and is not included. The wall length is a usual plot for that number of bedrooms, and the same length is used for one floor or two. It is not a structural design.</p>`],
  "disclosure/": ["How we make money", "How SendFair makes money: referral commissions and advertising, and why neither changes the ranking, which is sorted only by how much arrives.", `
<h1>How we make money</h1>
<p>SendFair is free to use. We earn money in the ways listed below, and in no other way. We do not list promo codes or take money for featuring an offer.</p>
<ul><li><strong>Referral commissions.</strong> ${hasAffiliate ? 'Some "Go to" buttons are affiliate links. If you open an account and make your first transfer, the provider may pay us a fee. You pay the same either way.' : 'We intend to earn a referral commission from some providers when you sign up through us. Those affiliate links are being added as each provider approves us, and you never pay more.'}</li>${hasAds ? `<li><strong>Advertising.</strong> Some pages show ads served by Google. Ads are labelled as ads, are never placed inside the ranking, and advertisers cannot choose or influence where a service ranks.</li>` : `<li><strong>Advertising.</strong> We don't show ads at the moment. If we ever do, they will be labelled, kept out of the ranking, and this page will say so.</li>`}</ul>
<p>Neither affects the ranking. Results are sorted only by how much your recipient receives. Providers that pay us nothing appear and rank on the same terms.</p>
<ul><li><strong>Sponsored listings.</strong> Builders, suppliers, SACCOs and banks can pay for a listing under the house calculator for a country. Each one is labelled Sponsored, sits outside the receipt and never changes a price, a quantity or the total. Sponsors never appear in the transfer rankings. See <a href="${link("../", "advertise/")}">advertise on SendFair</a>.</li><li><strong>Travel links.</strong> ${(partners.travel || {}).flightsWrap || (partners.travel || {}).esimWrap ? "Flight, hotel, eSIM, airport pickup, car hire, flight-delay claim and activity links on the Book a flight pages are affiliate links (through Travelpayouts). If you book, we may earn a commission at no extra cost to you." : "The flight and eSIM links on the Book a flight pages open the search sites directly and earn us nothing at the moment. If that changes, the links will be marked and this page will say so."}</li></ul>
<p>The receipt itself is not paid for by a supplier or a contractor. Choosing a roof sheet, a door or a tile does not earn us a fee.</p>`],
  "privacy/": ["Privacy policy", "How SendFair handles personal data: the little it collects, mostly an email if you set a rate alert, your rights, and how to contact us.", `
<h1>Privacy policy</h1>
<p>Last updated ${today}.</p>
<h2>What we collect and why</h2>
<ul>${privacyItems}</ul>
<h2>WhatsApp</h2>
<p>If you use the WhatsApp rate bot, the same rules apply: a one-way hash of your number, the alerts you ask for, and the number itself only while an alert is active so we can deliver it. Sending "stop" deletes both. We reply only inside WhatsApp's 24-hour service window and never send marketing broadcasts.</p>
<h2>Your rights</h2>
<p>If you are in the UK or Europe, data protection law gives you the right to ask what we hold about you, to have it corrected or deleted, and to object to its use. You can also complain to your data protection authority (the ICO in the UK). In practice we hold very little: usually only your email address, if you signed up for alerts.</p>
<h2>Links to providers</h2><p>When you follow a link to a transfer service, that service's own privacy policy applies.</p>
<h2>Contact</h2><p>For any privacy request, use <a href="${link("../", "contact/")}">the contact page</a>.</p>`],
  "terms/": ["Terms of use", "Who runs SendFair, what the site is and isn't, that it's not financial advice, that rates change, and the law that governs these terms.", `
<h1>Terms of use</h1>
<p>Last updated ${today}.</p>
<p>SendFair provides information to help you compare money transfer services, and an estimate of what it costs to build a simple house back home. It is not financial advice, we are not a money transfer business, and the house figure is not a contractor's quote.</p>
<p>The house estimate leaves out land, the contractor's fee and several other costs named on that page. Material menus use published types and published ranges. A guide is not a shop receipt. Always check the current price at the yard before you buy or send.</p>
<h2>Quote Check</h2>
<p>Quote Check is a paid comparison of a builder's quote with our published local prices. It is not a valuation, quantity survey, structural design or guarantee of workmanship. The one-off fee is shown before payment, and the free preview comes first. If we cannot produce a report after payment, we refund the fee. You confirm that you have the right to upload the quote and that it does not contain another person's private information. We may refuse or refund an order that cannot be read. A report link is private to you; do not publish it. Card payments are handled by our payment provider under its own terms. Uploaded files, extracted data and reports are deleted ${QC.retentionDays} days after the report, as described in the privacy policy.</p>
<p>We work to keep rates accurate, but they change through the day and can differ on the provider's site. Always confirm the final amount, fee and delivery time with the provider before paying. We are not responsible for transfers you make with any provider, or for losses from relying on a rate shown here.</p>
<p>Delivery-time reports come from other visitors and are shown as they are given.</p>
<p>Provider names belong to their owners. Their appearance here does not mean they endorse SendFair.</p>${config.legalName || config.companyNumber || config.legalAddress || config.governingLaw ? "<p>" + esc(config.legalName || config.siteName) + (config.companyNumber ? ", company number " + esc(config.companyNumber) : "") + (config.legalAddress ? ", " + esc(config.legalAddress) : "") + "." + (config.governingLaw ? " These terms are governed by " + esc(config.governingLaw) + " law." : "") + "</p>" : ""}`],
  "cookies/": ["Cookie policy", "How SendFair uses cookies: which are essential, which are optional for analytics, ads and affiliate tracking, and how to change your choice.", `
<h1>Cookie policy</h1>
<p>SendFair uses a small number of cookies and similar technologies. You can accept or refuse the optional ones from the banner on your first visit, and change your choice at any time from the "Cookie settings" link in the footer.</p>
<h2>Essential (always on)</h2>
<p>These are needed for the site to work: a note of your consent choice (so we do not ask again), and, only if you pick a language, a Google Translate cookie (googtrans) that remembers it.</p>
<h2>Analytics (Google Analytics)</h2>
<p>Google Analytics counts visits and which pages and links are used. In the UK, the European Economic Area and Switzerland it loads only if you accept optional cookies. Elsewhere it is on by default (cookies named _ga), and you can turn it off with "Essential only" in the banner or the "Cookie settings" link in the footer, which also deletes those cookies. We work out which region you are in from your connection's country, as Cloudflare reports it; if that can't be read, we ask first.</p>
<h2>Optional (only if you accept)</h2>
<ul><li>Microsoft Clarity, to understand how the site is used. It records how visitors move around the site.</li><li>Google advertising, to show ads, and Impact, an affiliate network that lets a provider credit us for a sign-up.</li></ul>
<p>Each of those services has its own privacy policy. You can compare rates without the optional ones.</p>`],
  "accessibility/": ["Accessibility", "How SendFair is built to be accessible: clear headings, keyboard navigation, labelled controls and screen-reader support, and how to report problems.", `
<h1>Accessibility</h1>
<p>We want SendFair to work for everyone, including people who use a screen reader, keyboard-only navigation or other assistive technology.</p>
<h2>What we do</h2>
<ul><li>Every page has one clear heading, a "skip to content" link, and text alternatives for images.</li><li>All controls can be used with a keyboard and are labelled.</li><li>Rates are given as text, not only colour.</li><li>Text is styled for strong contrast.</li></ul>
<h2>Tell us</h2>
<p>If something is hard to use, email <span class="email">${esc(config.contactEmail)}</span> and we will try to fix it.</p>`],
  "contact/": ["Contact SendFair", "How to contact SendFair to correct a rate or a house price, make a privacy request, report a provider update, or ask about a partnership.", `
<h1>Contact</h1>
<p>Use the form for a wrong rate or house price. Email <span class="email">${esc(config.contactEmail)}</span> for a privacy request, a provider update or a partnership enquiry.</p>
<form class="contact-form" id="sf-correct" action="/api/correct" method="post">
<label>What is wrong? <select name="kind" required><option value="rate">A transfer quote</option><option value="house">A house price</option><option value="other">Something else</option></select></label>
<label>Route or country <input name="route" maxlength="80" placeholder="UK to Kenya, or Kenya house"></label>
<label>Amount <input name="amount" maxlength="40" placeholder="250 GBP, or the house total"></label>
<label>Payout method <input name="payout" maxlength="40" placeholder="M-Pesa, bank or cash"></label>
<label>What the provider or receipt showed <textarea name="note" rows="4" maxlength="800" required placeholder="The figure on SendFair, the figure you saw, and the time."></textarea></label>
<label>Your email, if you want a reply <input name="email" type="email" maxlength="120" autocomplete="email"></label>
<label class="hp" hidden>Website <input name="website" tabindex="-1" autocomplete="off"></label>
<button class="btn" type="submit">Send the correction</button>
<p class="note" id="sf-correct-msg" aria-live="polite"></p>
</form>
<script>(function(){var f=document.getElementById("sf-correct"),m=document.getElementById("sf-correct-msg");if(!f)return;f.addEventListener("submit",function(e){e.preventDefault();var d={};new FormData(f).forEach(function(v,k){d[k]=v;});m.textContent="Sending…";fetch("/api/correct",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(d)}).then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});}).then(function(x){m.textContent=x.ok?"Thank you. We will recheck it.":(x.j&&x.j.error)||"Could not send. Email hello@sendfair.africa.";if(x.ok)f.reset();}).catch(function(){m.textContent="Could not send. Email hello@sendfair.africa.";});});})();</script>
<h2>A rate that does not match</h2>
<p>Send the route, the amount, the payout method and a screenshot of the provider's screen. The quote is rechecked, usually the same day. The <a href="${link("../", "guides/send-money/when-a-quote-looks-wrong/")}">guide on a wrong quote</a> lists what to include.</p>
<h2>Privacy</h2>
<p>A request to see, correct or delete what we hold goes to the same address. The <a href="${link("../", "privacy/")}">privacy policy</a> says how little is stored.</p>
<h2>Who replies</h2>
<p>${esc(config.legalName || config.businessName || config.siteName)} runs the site from Nairobi. SendFair does not send money and does not build houses.</p>`,
    [{ "@context": "https://schema.org", "@type": "ContactPage", name: "Contact SendFair", url: `${site}/contact/`, description: "Email SendFair about a rate, a privacy request or a provider update." }]]
};
// Trust pages (about, method, disclosure, legal) carry a WebPage node tied to the SendFair Organization,
// so search engines and AI assistants can see who publishes the site and how it ranks.
const TRUST_TYPES = { "about/": "AboutPage", "contact/": "ContactPage" };
const trustOrg = { "@type": "Organization", name: config.siteName, url: site + "/", logo: `${site}/icon-512.png`, ...(config.contactEmail ? { email: config.contactEmail } : {}), ...(config.legalName || config.businessName ? { legalName: config.legalName || config.businessName } : {}), ...(config.founderName ? { founder: { "@type": "Person", name: config.founderName } } : {}) };
const trustLd = (rel, title, desc) => ({ "@context": "https://schema.org", "@type": TRUST_TYPES[rel] || "WebPage", name: title, description: desc, url: `${site}/${rel}`, inLanguage: "en", publisher: trustOrg, ...(rel === "about/" ? { mainEntity: trustOrg } : {}) });
for (const [rel, [title, desc, html, extraLd]] of Object.entries(trust)) {
  write(rel + "index.html", page({ prefix: "../", canonical: rel, rank: false, title: `${title} · ${config.siteName}`, description: desc, jsonld: extraLd && extraLd.length ? extraLd : [trustLd(rel, title, desc)], body: `<section class="block page"><div class="wrap"><article class="prose">${insertContentAds(html)}</article></div></section>` }));
  urls.push(rel);
}
writeGuides();

write("offline.html", page({ prefix: "/", canonical: null, rank: false, title: `You're offline · ${config.siteName}`, description: "No connection.", noindex: true, body: `<section class="block page"><div class="wrap"><article class="prose"><h1>You're offline</h1><p>SendFair needs a connection to show today's rates. A page you already opened can still appear, with the figures from that visit, not a new check.</p><p><a class="btn" href="/">Try again</a></p></article></div></section>` }));
write("404.html", page({ prefix: "/", canonical: null, rank: false, title: `Page not found · ${config.siteName}`, description: "Page not found.", noindex: true, body: `<section class="block page"><div class="wrap"><article class="prose"><h1>That page isn't here</h1><p>The link may be old or mistyped. Search the site, or pick up from one of the three steps.</p><form class="search-404" action="/search/" method="get" role="search"><label for="q404" class="sr-only">Search SendFair</label><input id="q404" name="q" type="search" placeholder="Search SendFair"><button class="btn" type="submit">Search</button></form><ul class="route-links big"><li><a href="/">Home</a></li><li><a href="/cost-to-build/">Price a house</a></li><li><a href="/send-money-to/">Compare transfers</a></li><li><a href="/flying-home/">Book a flight</a></li><li><a href="/guides/">Guides</a></li></ul></article></div></section>` }));

// Rate Desk (never indexed)
fs.mkdirSync(path.join(OUT, "admin"), { recursive: true });
fs.writeFileSync(path.join(OUT, "admin/index.html"), fs.readFileSync(path.join(ROOT, "src/admin.html"), "utf8").replace(/assets\/fonts\.css(?!\?)/g, `assets/fonts.css?v=${V.fonts}`).replace(/assets\/rank\.js(?!\?)/g, `assets/rank.js?v=${V.rank}`));
fs.mkdirSync(path.join(OUT, "admin/quote-checks"), { recursive: true });
fs.writeFileSync(path.join(OUT, "admin/quote-checks/index.html"), fs.readFileSync(path.join(ROOT, "src/quote-check-admin.html"), "utf8"));

// SEO and hosting files
writeBuildPages();
writeFlyingHome();
writeFarePages();
writeWalletPages();
writeLandGuides();
writeChristmasHub();
writeSchoolFees();
writeCommunities();
writeWhatsappWeekly();
writeChecklist();
writeBuildSurvey();
writeAdvertisePage();
writeFollowPage();
writeEmbedPage();
writeReports();
writeDataPages({ page, write, link, esc, plain, R, BC, buildCosts, midmarket, config, site, urls, crumbs, crumbNav, faqLd, faqBlock, NOW, corridors, providers, BUILD_DATE }, loadMaterialsIndex(ROOT));
writeFrenchPages();
writeGrowthPages({ page, write, link, esc, plain, R, BC, buildCosts, midmarket, corridors, receiverById, senderById, providers, routeContext, history, config, site, urls, crumbs, faqLd, crumbNav, faqBlock, waChannel, fitTitle, fitDescription, joinList, dateLong, NOW, hubPath, corridorPath, MONTH_SHORT, coverage }, GROWTH);
writeNativePages({ page, write, link, esc, plain, R, BC, buildCosts, midmarket, corridors, config, site, urls, buildWidget, BUILD_DATE, HOUSE_CONVERTED, routeContext, dateLong });

function inlineLinks(prefix, text) {
  const safe = esc(text);
  return safe.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const external = href.startsWith("http");
    const url = external ? href : link(prefix, href.replace(/^\//, ""));
    const extra = external ? ' target="_blank" rel="noopener"' : "";
    return `<a href="${url}"${extra}>${label}</a>`;
  });
}
// Homepage guides: both topics side by side (building, sending money), a few each, then every guide.
function homeGuides(prefix) {
  let guides;
  try { guides = read("data/guides.json"); } catch { return ""; }
  const day = new Date(NOW).toISOString().slice(0, 10);
  const live = (guides.articles || []).filter((a) => a.status !== "draft" && !(a.publishAt && a.publishAt > day));
  const pick = (slugs) => slugs.map((slug) => live.find((a) => a.slug === slug)).filter(Boolean);
  const cols = [
    ["build-a-house", "Building back home", pick(["3-bedroom-house-cost-kenya", "cost-to-build-a-house-in-nigeria", "cost-to-build-a-house-in-ghana", "how-many-bags-of-cement-for-a-house", "mason-and-fundi-day-rates"]).slice(0, 3)],
    ["send-money", "Sending money home", pick(["send-money-to-build-a-house", "how-to-cut-remittance-costs", "zero-fee-is-not-free", "avoid-transfer-scams", "send-a-large-amount"]).slice(0, 3)]
  ].filter(([slug, , list]) => list.length && (guides.pillars || []).some((p) => p.slug === slug));
  if (!cols.length) return "";
  return `<section class="block home-guides" id="guides"><div class="wrap">
<div class="section-head"><h2>Guides</h2></div>
<div class="hg-grid">${cols.map(([slug, name, list]) => `<div class="hg-col"><h3><a href="${link(prefix, `guides/${slug}/`)}">${esc(name)}</a></h3><ul class="hg-list">${list.map((a) => `<li><a href="${link(prefix, `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul></div>`).join("")}</div>
<p class="hg-all"><a class="btn btn-ghost" href="${link(prefix, "guides/")}">Browse all ${live.length} guides</a></p>
</div></section>`;
}

function tagLabel(tag) {
  // Country tags show the country's name ("Côte d'Ivoire", not "Ivorycoast"); other tags read as words.
  const names = { uk: "UK", us: "US", "cfa-franc": "CFA franc" };
  if (names[tag]) return names[tag];
  if (receiverById[tag]) return receiverById[tag].name;
  const t = tag.replace(/-/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function guideLive(article) {
  if (!article || article.status === "draft") return false;
  if (article.publishAt && article.publishAt > today) return false;
  return true;
}
function writeGuides() {
  const guides = read("data/guides.json");
  const authors = guides.authors || [{ slug: "sendfair", name: "SendFair", bio: "SendFair is written by Continental Flow Ltd in Nairobi." }];
  const authorOf = (slug) => authors.find((a) => a.slug === slug) || authors[0];
  const isPerson = (a) => a && a.type === "Person";
  const authorLd = (a) => isPerson(a)
    ? { "@type": "Person", name: a.name, url: `${site}/guides/author/${a.slug}/`, ...(a.jobTitle ? { jobTitle: a.jobTitle } : {}), ...(a.credentials ? { hasCredential: a.credentials.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c })) } : {}), ...(a.alumniOf ? { alumniOf: a.alumniOf.map((n) => ({ "@type": "EducationalOrganization", name: n })) } : {}), ...(a.knowsAbout ? { knowsAbout: a.knowsAbout } : {}), worksFor: { "@type": "Organization", name: config.siteName, url: site + "/" } }
    : { "@type": "Organization", name: a.name, url: `${site}/guides/author/${a.slug}/` };
  const articleLd = (item, rel) => {
    const author = authorOf(item.author);
    return {
      "@context": "https://schema.org", "@type": "Article", headline: item.seoTitle || item.title, description: item.seoDescription || item.description,
      dateModified: item.updated, datePublished: item.updated,
      author: authorLd(author),
      publisher: { "@type": "Organization", name: config.siteName, url: site + "/" }, mainEntityOfPage: `${site}/${rel}`
    };
  };
  const subBlocks = (parts, prefix, level) => (parts || []).map((part) => {
    const heading = level === 4 ? `<h4>${esc(part.h)}</h4>` : `<h3>${esc(part.h)}</h3>`;
    const paras = (part.paragraphs || []).map((p) => `<p>${inlineLinks(prefix, p)}</p>`).join("");
    return heading + paras + (level === 3 ? subBlocks(part.points, prefix, 4) : "");
  }).join("");
  const guideShare = (urlPath, title) => {
    const url = `${site}/${urlPath}`;
    const u = encodeURIComponent(url);
    const text = encodeURIComponent(title);
    return `<div class="share"><a href="https://wa.me/?text=${encodeURIComponent(title + " " + url)}" target="_blank" rel="noopener">WhatsApp</a><a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener">Facebook</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener">LinkedIn</a><a href="https://twitter.com/intent/tweet?url=${u}&text=${text}" target="_blank" rel="noopener">X</a><a href="mailto:?subject=${text}&body=${u}">Email</a><button type="button" data-copy="${esc(url)}">Copy link</button><button type="button" data-save="${esc(urlPath)}" data-title="${esc(title)}">Save</button><span class="share-msg" aria-live="polite"></span></div>`;
  };
  // Weekly rate email box on guide articles: the route comes from the article's country tags when it has them.
  const newsForm = (item, prefix) => {
    const tags = new Set((item && item.tags) || []);
    return weeklyForm(corridors.senders.find((x) => tags.has(x.id)) || S0, corridors.receivers.find((x) => tags.has(x.id)) || R0, prefix);
  };
  const render = (item, prefix, crumbsItems, siblings) => {
    const isArticle = !!item.pillar;
    const steps = (item.steps || []).length ? `<h2 id="steps">Steps</h2><ol class="howto">${item.steps.map((s) => `<li><h3>${esc(s.name)}</h3><p>${esc(s.text)}</p></li>`).join("")}</ol>` : "";
    const sections = (item.sections || []).map((s) => `<h2 id="${esc(s.id)}">${esc(s.h)}</h2>${(s.paragraphs || []).map((p) => `<p>${inlineLinks(prefix, p)}</p>`).join("")}${subBlocks(s.subs, prefix, 3)}`).join("");
    const more = siblings.length ? `<h2 id="related">Related guides</h2><ul class="route-links">${siblings.map((s) => `<li><a href="${link(prefix, s.href)}">${esc(s.title)}</a></li>`).join("")}</ul>` : "";
    const faqs = item.faq || [];
    const faqHtml = faqs.length ? `<h2 id="questions">Questions</h2>${faqBlock(faqs)}` : "";
    const author = isArticle ? authorOf(item.author) : null;
    const byline = author ? `<p class="note byline">By <a href="${link(prefix, `guides/author/${author.slug}/`)}">${esc(author.name)}</a>${author.byline ? `, ${esc(author.byline)}` : ""}. Updated ${esc(item.updated || "")}.</p>` : "";
    const tags = isArticle && (item.tags || []).length ? `<p class="tag-row">${item.tags.map((t) => `<a href="${link(prefix, `guides/tag/${t}/`)}">${esc(tagLabel(t))}</a>`).join("")}</p>` : "";
    const share = isArticle ? guideShare(crumbsItems[crumbsItems.length - 1][1], item.title) : "";
    const tocItems = [
      ...(item.steps && item.steps.length ? [["steps", "Steps"]] : []),
      ...(item.sections || []).map((s) => [s.id, s.h]),
      ...(siblings.length ? [["related", "Related"]] : []),
      ...(faqs.length ? [["questions", "Questions"]] : [])
    ];
    const toc = tocItems.length > 1 ? `<nav class="secnav" aria-label="On this page"><div class="wrap">${tocItems.map(([id, label]) => `<a href="#${esc(id)}">${esc(label)}</a>`).join("")}</div></nav>` : "";
    // Long guides get a short jump list under the opening paragraph (lean pass, Dec 2026).
    const html = `${crumbNav(prefix, crumbsItems)}<h1>${esc(item.title)}</h1>${byline}${tags}<p class="lede">${inlineLinks(prefix, item.lede || "")}</p>${share}${steps}${sections}${isArticle ? newsForm(item, prefix) : ""}${more}${faqHtml}`;
    const rel = crumbsItems[crumbsItems.length - 1][1];
    const ld = [articleLd(item, rel), crumbs(crumbsItems)];
    if (item.steps && item.steps.length) ld.push(howToLd(item.seoTitle || item.title, item.seoDescription || item.description, item.steps));
    if (faqs.length) ld.push(faqLd(faqs));
    return { html: insertContentAds(html), ld, rel, toc };
  };
  const live = (guides.articles || []).filter(guideLive);
  const relatedOf = (article) => {
    const tags = new Set(article.tags || []);
    const scored = live.filter((a) => a.slug !== article.slug).map((a) => ({
      a, score: (a.tags || []).filter((t) => tags.has(t)).length + (a.pillar === article.pillar ? 0.25 : 0)
    })).filter((x) => x.score >= 1).sort((a, b) => b.score - a.score || String(b.a.updated).localeCompare(String(a.a.updated)));
    const picks = (scored.length ? scored.slice(0, 4).map((x) => x.a) : live.filter((a) => a.pillar === article.pillar && a.slug !== article.slug).slice(0, 4));
    const pillar = guides.pillars.find((p) => p.slug === article.pillar);
    return [{ href: `guides/${article.pillar}/`, title: pillar ? pillar.title : "Guide" }].concat(picks.map((a) => ({ href: `guides/${a.pillar}/${a.slug}/`, title: a.title })));
  };
  const indexRel = "guides/";
  const pillarCards = guides.pillars.map((p) => `<a class="guide-card" href="${link("../", `guides/${p.slug}/`)}"><span class="k">Guide</span><strong>${esc(p.title)}</strong><span class="s">${esc(p.lede)}</span></a>`).join("");
  const latest = live.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated))).slice(0, 6);
  const mentions = {};
  const linkRe = /\]\((\/[^)]+)\)/g;
  const rawGuides = JSON.stringify(live);
  let found;
  while ((found = linkRe.exec(rawGuides))) mentions[found[1]] = (mentions[found[1]] || 0) + 1;
  const mentioned = Object.entries(mentions).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const latestHtml = `<h2>Recently updated</h2><ul class="route-links">${latest.map((a) => `<li><a href="${link("../", `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a> <span class="note">${esc(a.updated || "")}</span></li>`).join("")}</ul>`;
  const linkedHtml = mentioned.length ? `<h2>Linked from the guides</h2><p class="note">Counted from links written in the guides. This is not a most-read list.</p><ul class="route-links">${mentioned.map(([href, n]) => `<li><a href="${link("../", href.replace(/^\//, ""))}">${esc(href)}</a> <span class="note">${n} link${n === 1 ? "" : "s"}</span></li>`).join("")}</ul>` : `<h2>Linked from the guides</h2><p>None of the guides link to another guide yet. They point at the comparison and the calculator.</p>`;
  const savedHtml = `<div id="sf-saved" hidden><h2>Saved on this device</h2><ul class="route-links" id="sf-saved-list"></ul></div>`;
  write(indexRel + "index.html", page({
    prefix: "../", canonical: indexRel, rank: false, title: `Guides · ${config.siteName}`,
    description: "Plain guides to building a house back home and sending the money for it: how to check a builder's quote, read the calculator and compare transfers.",
    jsonld: [crumbs([[config.siteName, ""], ["Guides", indexRel]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">${insertContentAds(`${crumbNav("../", [[config.siteName, ""], ["Guides", indexRel]])}<h1>Guides</h1><p class="lede">Two subjects: comparing a transfer by the amount that arrives, and checking what a house back home costs to build. Each article links to the live page that holds the current figures.</p>${savedHtml}<div class="guide-grid">${pillarCards}</div>${latestHtml}${linkedHtml}`)}</article></div></section>`
  }));
  urls.push(indexRel);
  for (const pillar of guides.pillars) {
    const children = live.filter((a) => a.pillar === pillar.slug);
    const rel = `guides/${pillar.slug}/`;
    const built = render({ ...pillar, sections: pillar.sections.concat([{ id: "articles", h: "Articles", paragraphs: ["Open the article that matches the question you have. The calculator or the route page next to it is the current figure."] }]) }, "../../", [[config.siteName, ""], ["Guides", "guides/"], [pillar.title, rel]], []);
    const list = `<ul class="route-links">${children.map((a) => `<li><a href="${link("../../", `guides/${pillar.slug}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul>`;
    write(rel + "index.html", page({
      prefix: "../../", canonical: rel, rank: false, title: `${pillar.seoTitle || pillar.title} · ${config.siteName}`, description: guideDescription(pillar),
      jsonld: built.ld, body: `${built.toc}<section class="block page"><div class="wrap"><article class="prose wide">${built.html}${list}</article></div></section>`
    }));
    urls.push(rel);
    for (const article of children) {
      const aRel = `guides/${pillar.slug}/${article.slug}/`;
      const pageBuilt = render(article, "../../../", [[config.siteName, ""], ["Guides", "guides/"], [pillar.title, rel], [article.title, aRel]], relatedOf(article));
      const ogName = article.og || `guide-${article.pillar}-${article.slug}`;
      write(aRel + "index.html", page({
        prefix: "../../../", canonical: aRel, rank: false, og: ogName, ogType: "article",
        title: `${article.seoTitle || article.title} · ${config.siteName}`, description: guideDescription(article),
        jsonld: pageBuilt.ld, body: `${pageBuilt.toc}<section class="block page"><div class="wrap"><article class="prose" data-guide="${esc(article.slug)}" data-tags="${esc((article.tags || []).join(","))}">${pageBuilt.html}</article></div></section>`
      }));
      urls.push(aRel);
    }
  }
  const tagSet = [...new Set(live.flatMap((a) => a.tags || []))].sort();
  for (const tag of tagSet) {
    const rel = `guides/tag/${tag}/`;
    const rows = live.filter((a) => (a.tags || []).includes(tag));
    write(rel + "index.html", page({
      prefix: "../../../", canonical: rel, rank: false, noindex: true, title: `${tagLabel(tag)} · Guides · ${config.siteName}`,
      description: `SendFair guides tagged ${tagLabel(tag)}.`,
      jsonld: [crumbs([[config.siteName, ""], ["Guides", "guides/"], [tagLabel(tag), rel]])],
      body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../../../", [[config.siteName, ""], ["Guides", "guides/"], [tagLabel(tag), rel]])}<h1>${esc(tagLabel(tag))}</h1><p class="lede">Guides that share this topic. The order is the order they were written, not a popularity ranking.</p><ul class="route-links">${rows.map((a) => `<li><a href="${link("../../../", `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul></article></div></section>`
    }));
  }
  for (const author of authors) {
    const rel = `guides/author/${author.slug}/`;
    const rows = live.filter((a) => (a.author || "sendfair") === author.slug);
    const person = isPerson(author);
    if (person) PERSON_AUTHOR_PAGES.add(rel);
    // A person's page: who they are, what they bring, how the guides are checked, then their guides by subject.
    const about = person ? `${(author.about || []).map((p) => `<p>${inlineLinks("../../../", p)}</p>`).join("")}${(author.credentials || []).length ? `<h2>Qualifications</h2><ul>${author.credentials.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}${(author.method || []).length ? `<h2>How the guides are checked</h2>${author.method.map((p) => `<p>${inlineLinks("../../../", p)}</p>`).join("")}` : ""}` : "";
    const byPillar = person ? guides.pillars.map((pl) => {
      const list = rows.filter((a) => a.pillar === pl.slug);
      return list.length ? `<h2>${esc(pl.title)}</h2><ul class="route-links">${list.map((a) => `<li><a href="${link("../../../", `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul>` : "";
    }).join("") : `<ul class="route-links">${rows.map((a) => `<li><a href="${link("../../../", `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a></li>`).join("")}</ul>`;
    const ld = [crumbs([[config.siteName, ""], ["Guides", "guides/"], [author.name, rel]])];
    if (person) ld.unshift({ "@context": "https://schema.org", "@type": "ProfilePage", url: `${site}/${rel}`, mainEntity: authorLd(author) });
    write(rel + "index.html", page({
      prefix: "../../../", canonical: rel, rank: false, title: person ? `${author.name}, ${author.byline || "author"} · ${config.siteName}` : `${author.name} · ${config.siteName}`,
      description: author.bio,
      jsonld: ld,
      body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../../../", [[config.siteName, ""], ["Guides", "guides/"], [author.name, rel]])}<h1>${esc(author.name)}</h1><p class="lede">${esc(author.bio || "")}</p>${about}${person && rows.length ? `<h2 id="guides">Guides by ${esc(author.name)}</h2>` : ""}${byPillar}</article></div></section>`
    }));
    urls.push(rel);
  }
  const searchItems = [
    ...live.map((a) => ({ kind: "guide", slug: a.slug, title: a.title, description: a.description || "", url: `guides/${a.pillar}/${a.slug}/`, tags: a.tags || [] })),
    ...guides.pillars.map((p) => ({ kind: "guide", slug: p.slug, title: p.title, description: p.description || "", url: `guides/${p.slug}/`, tags: [] })),
    ...Object.entries(buildCosts.countries || {}).map(([id, c]) => ({ kind: "house", slug: id, title: `Cost to build a house in ${c.name}`, description: `Receipt check for a simple house in ${c.name}.`, url: `cost-to-build/${id}/`, tags: [id] })),
    { kind: "house", slug: "material-prices", title: "Material prices", description: "Cement, steel, blocks, sand and a mason day.", url: "cost-to-build/material-prices/", tags: ["prices"] },
    ...Object.entries(LAND_GUIDES).map(([id, g]) => ({ kind: "guide", slug: `buying-land-${id}`, title: `Buying land in ${g.name} safely`, description: "Official search, surveyor, consents, lawyer and registration.", url: `guides/buying-land/${id}/`, tags: [id, "land"] })),
    ...Object.keys(SCHOOL_FEES).filter((id) => fs.existsSync(path.join(OUT, `school-fees/${id}/index.html`))).map((id) => ({ kind: "guide", slug: `school-fees-${id}`, title: `Paying school fees in ${receiverById[id].name} from abroad`, description: "How much to send to cover the fee.", url: `school-fees/${id}/`, tags: [id, "school fees"] })),
    { kind: "guide", slug: "christmas", title: "Sending money home for Christmas", description: "When to send and the best service today.", url: "send-money-home-for-christmas/", tags: ["christmas", "december"] },
    { kind: "guide", slug: "for-communities", title: "Free tools for diaspora communities", description: "Rate box, WhatsApp channel and house tools for associations and churches.", url: "for-communities/", tags: ["embed"] },
    { kind: "house", slug: "stage-payments", title: "Pay your builder in stages", description: "Plan stage payments and compare the transfer for each one.", url: "cost-to-build/stage-payments/", tags: ["planner", "builder", "payments"] },
    ...MATERIAL_PAGE_COUNTRIES.flatMap((id) => materialAvail(id).map((m) => ({ kind: "house", slug: `${id}-${m.slug}`, title: `Price of ${m.name} in ${buildCosts.countries[id].name}`, description: `${capFirst(m.h)} in ${materialWhere(buildCosts.countries[id])}, with sources.`, url: `cost-to-build/${id}/${m.slug}/`, tags: [id, "prices", m.key] }))),
    ...(config.priorityRoutes || []).filter((k) => fs.existsSync(path.join(OUT, `guides/best-way-to-send-money/${k.replace("-", "-to-")}/index.html`))).map((k) => { const [a, b] = k.split("-"); return { kind: "guide", slug: `best-way-${k}`, title: `Best way to send money from ${senderById[a].short} to ${receiverById[b].name}`, description: "This month's best service and rate moves.", url: `guides/best-way-to-send-money/${a}-to-${b}/`, tags: [b, a] }; }),
    { kind: "house", slug: "same-house", title: "The same house in every country", description: "One floor area priced in each country.", url: "cost-to-build/same-house/", tags: ["prices"] },
    { kind: "house", slug: "calculator", title: "Cost to build a house", description: "The house calculator.", url: "cost-to-build/", tags: ["calculator"] },
    { kind: "house", slug: "what-this-receipt-is", title: "What this receipt prices", description: "A block-and-sheet house. Factory systems are a different product.", url: "cost-to-build/what-this-receipt-is/", tags: ["receipt"] },
    { kind: "house", slug: "senegal-fr", title: "Coût pour construire au Sénégal", description: "Reçu en français pour une maison à Dakar.", url: "fr/cost-to-build/senegal/", tags: ["senegal", "fr"] },
    { kind: "house", slug: "ivorycoast-fr", title: "Coût pour construire en Côte d'Ivoire", description: "Reçu en français pour une maison à Abidjan.", url: "fr/cost-to-build/ivorycoast/", tags: ["ivorycoast", "fr"] },
    { kind: "house", slug: "mali-fr", title: "Coût pour construire au Mali", description: "Reçu en français pour une maison à Bamako.", url: "fr/cost-to-build/mali/", tags: ["mali", "fr"] },
    { kind: "house", slug: "cameroon-fr", title: "Coût pour construire au Cameroun", description: "Reçu en français pour une maison à Douala et Yaoundé.", url: "fr/cost-to-build/cameroon/", tags: ["cameroon", "fr"] },
    { kind: "house", slug: "drc-fr", title: "Coût pour construire en RD Congo", description: "Reçu en français. Le reçu est un guide converti depuis Nairobi.", url: "fr/cost-to-build/drc/", tags: ["drc", "fr"] },
    { kind: "house", slug: "rwanda-fr", title: "Coût pour construire au Rwanda", description: "Reçu en français pour une maison à Kigali.", url: "fr/cost-to-build/rwanda/", tags: ["rwanda", "fr"] },
    ...corridors.receivers.map((r) => ({ kind: "money", slug: r.id, title: `Send money to ${r.name}`, description: `Compare transfers into ${r.name}.`, url: hubPath(r), tags: [r.id] })),
    { kind: "page", slug: "methodology", title: "How we rank", description: "How SendFair orders a transfer.", url: "methodology/", tags: [] },
    { kind: "page", slug: "contact", title: "Contact", description: "Email SendFair.", url: "contact/", tags: [] }
  ];
  write("data/search.json", JSON.stringify({ items: searchItems }));
  write("search/index.html", page({
    prefix: "../", canonical: "search/", rank: false, title: `Search · ${config.siteName}`,
    description: "Search SendFair's house costs, guides and receiving countries in one box. The words you type stay in this browser and are never sent to us.",
    jsonld: [crumbs([[config.siteName, ""], ["Search", "search/"]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../", [[config.siteName, ""], ["Search", "search/"]])}<h1>Search</h1><p class="lede">Guides, house-cost pages and receiving countries. A search is saved only in this browser.</p><form id="sf-search" class="search-form" role="search"><label class="label" for="sf-q">Search</label><input id="sf-q" name="q" type="search" autocomplete="off"><label class="label" for="sf-search-section">Section</label><select id="sf-search-section"><option value="">All</option><option value="guide">Guides</option><option value="house">House costs</option><option value="money">Send money</option></select><button type="submit">Search</button></form><p id="sf-search-suggest" class="tag-row"></p><div id="sf-search-out"></div></article></div></section>`
  }));
  urls.push("search/");
  const blank = (value, label) => `<li>${esc(label)}: ${value ? "set" : "not set"}</li>`;
  const deskRows = (guides.articles || []).map((a) => {
    const liveRow = guideLive(a);
    const state = a.status === "draft" ? "Draft" : (a.publishAt && a.publishAt > today ? `Scheduled ${a.publishAt}` : "Published");
    const days = a.updated ? Math.round((Date.parse(today) - Date.parse(a.updated)) / 86400000) : null;
    const notes = [
      !liveRow ? "Held out of the site and the sitemap" : "",
      days != null && days > 90 ? `Updated ${days} days ago` : "",
      !(a.tags || []).length ? "No tags" : "",
      !(a.description || "").trim() ? "No description" : "",
      (a.seoDescription || a.description || "").length > 170 ? "Description is long for a search result" : ""
    ].filter(Boolean).join(". ");
    const titleCell = liveRow ? `<a href="${link("../../", `guides/${a.pillar}/${a.slug}/`)}">${esc(a.title)}</a>` : esc(a.title);
    return `<tr><td>${titleCell}</td><td>${esc(state)}</td><td>${esc(a.updated || "")}</td><td>${esc((a.tags || []).join(", "))}</td><td>${a.seoTitle ? "Custom" : "Headline"}</td><td>${esc(notes || "OK")}</td></tr>`;
  }).join("");
  const redirectRows = readOptional("data/redirects.json", []).filter((r) => r && r.from && r.to && !r.example);
  write("admin/guides/index.html", page({
    prefix: "../../", canonical: "admin/guides/", noindex: true, rank: false, title: `Guide checklist · ${config.siteName}`,
    description: "Editorial checklist for SendFair guides. Not indexed.",
    body: `<section class="block page"><div class="wrap"><article class="prose wide"><h1>Guide checklist</h1><p class="lede">A static reading of the guide file. There is no login and no traffic count. Drafts and future dates are left out of the public pages.</p><div class="table-wrap"><table class="desk"><thead><tr><th>Guide</th><th>Status</th><th>Updated</th><th>Tags</th><th>Title tag</th><th>Notes</th></tr></thead><tbody>${deskRows}</tbody></table></div><h2>On this browser</h2><p id="sf-vitals">No speed note in this browser yet.</p><p id="sf-desk-searches">No searches stored in this browser.</p><h2>Advertising</h2><p>Slots are edited in config.json. Nothing here is invented.</p><ul>${blank(config.adsenseClient, "AdSense publisher ID")}${blank(config.adsenseSlots && config.adsenseSlots.afterIntro, "Slot after the introduction")}${blank(config.adsenseSlots && config.adsenseSlots.midPage, "Mid-page slot")}${blank(config.adsenseSlots && config.adsenseSlots.sticky, "Sticky slot")}${blank(config.adManagerNetwork, "Google Ad Manager network")}${blank(config.adManagerSlot, "Google Ad Manager slot")}${blank(config.ga4MeasurementId, "Google Analytics")}${blank(config.gtmContainerId, "Tag Manager")}${blank(config.clarityProjectId, "Clarity")}${blank(config.newsletterFormAction, "Newsletter form")}</ul><h2>Redirects</h2>${redirectRows.length ? `<ul>${redirectRows.map((r) => `<li>${esc(r.from)} → ${esc(r.to)} (${esc(String(r.code || 301))})</li>`).join("")}</ul>` : "<p>No redirects are published. Rows marked example in data/redirects.json are skipped.</p>"}<h2>Pictures</h2><p>Each guide can set og to a file name in src/og. Otherwise the build looks for a title card named guide-{pillar}-{slug}.png. That card is type, not a photograph. A featured picture is not used as the share image unless og is set to it.</p></article></div></section>`
  }));
}

function writeHtmlSitemap() {
  const pretty = (u) => (u === "" ? "Home" : u.replace(/\/$/, "").split("/").pop().replace(/-/g, " "));
  const groups = [
    ["Guides", (u) => u.startsWith("guides/")],
    ["Quote Check", (u) => u.startsWith("quote-check/")],
    ["Cost to build", (u) => u.startsWith("cost-to-build/")],
    ["Send money", (u) => u.startsWith("send-money") && !/^send-money\/[^/]+\/\d+\/$/.test(u)],
    ["Services and rates", (u) => u.startsWith("providers/") || u.startsWith("compare/") || u.startsWith("rates/")],
    ["About this site", (u) => !u.startsWith("guides/") && !u.startsWith("quote-check/") && !u.startsWith("cost-to-build/") && !u.startsWith("send-money") && !u.startsWith("providers/") && !u.startsWith("compare/") && !u.startsWith("rates/")]
  ];
  const body = groups.map(([name, test]) => {
    const list = urls.filter(test);
    if (!list.length) return "";
    return `<h2>${esc(name)}</h2><ul class="route-links">${list.map((u) => `<li><a href="${link("../", u)}">${esc(pretty(u))}</a></li>`).join("")}</ul>`;
  }).join("");
  write("sitemap/index.html", page({
    prefix: "../", canonical: "sitemap/", rank: false, title: `All pages · ${config.siteName}`,
    description: "The index of every public SendFair page: house-build costs for 17 countries, money transfer routes, guides, tools and the pages about the site.",
    jsonld: [crumbs([[config.siteName, ""], ["All pages", "sitemap/"]])],
    body: `<section class="block page"><div class="wrap"><article class="prose wide">${crumbNav("../", [[config.siteName, ""], ["All pages", "sitemap/"]])}<h1>All pages</h1><p class="lede">The public pages on SendFair. The machine-readable list is <a href="${site}/sitemap.xml">sitemap.xml</a>.</p>${body}</article></div></section>`
  }));
  urls.push("sitemap/");
}
for (let i = urls.length - 1; i >= 0; i--) if (thinPages.has(urls[i])) urls.splice(i, 1);
if (thinPages.size) console.log(`Thin-page guard: ${thinPages.size} short pages set to noindex and left out of the sitemap`);
for (let i = urls.length - 1; i >= 0; i--) if (hiddenPages.has(urls[i])) urls.splice(i, 1);
if (hiddenPages.size) console.log(`Template guard: ${hiddenPages.size} templated or mostly-converted pages set to noindex and left out of the sitemap (${[...HOUSE_CONVERTED].join(", ") || "no country"} below 50% local house prices)`);
writeHtmlSitemap();
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map((u) => { const lm = lastmodFor(u); const alts = sitemapAlts[u]; return `  <url><loc>${site}/${u}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}${alts ? alts.map((a) => `<xhtml:link rel="alternate" hreflang="${a.lang}" href="${a.href}"/>`).join("") : ""}</url>`; }).join("\n")}\n</urlset>\n`);
// AI answer engines may read the site so SendFair can be cited in their answers; model-training crawlers are
// blocked separately by Cloudflare's managed robots.txt, which Cloudflare puts above these lines.
// llms.txt: a plain summary for AI assistants (ChatGPT, Perplexity, Claude, Google AI) of what
// SendFair is, how it ranks, today's headline figures and where the main pages are.
{
  const lines = (config.priorityRoutes || []).map((k) => { const [a, b] = k.split("-"); const s = senderById[a], r = receiverById[b]; if (!s || !r) return null; const top = routeContext(s, r, "", config.defaultAmounts[s.currency]).rows.filter((x) => !x.stale)[0]; return top ? `- ${capFirst(s.short)} to ${r.name}: ${top.p.name} gives the most today; ${plain(R.money(config.defaultAmounts[s.currency], s.currency, 0))} arrives as ${plain(R.money(top.gets, r.currency))} (${site}/${corridorPath(s, r)})` : null; }).filter(Boolean);
  const ke = BC.estimate(buildCosts, "kenya", 110, 1, midmarket.rates || {});
  const txt = `# ${config.siteName}

> SendFair (sendfair.africa) is an independent, free site for Africans abroad who are building a house back home. It prices a simple house in ${Object.keys(buildCosts.countries).length} African countries line by line (materials, trade days and the permit, each with its source), publishes building guides, and compares money transfer services to ${corridors.receivers.length} African countries by the amount that actually arrives after fees and the exchange-rate margin. Run by Continental Flow Ltd, Nairobi. No service can pay for a better ranking.

## How the ranking works
- Services are ranked only by the amount the recipient gets for the same amount sent, after the fee and the exchange-rate margin.
- Prices are checked through the day from providers' own pages and Wise's public comparison data; old quotes are flagged after ${staleH} hours and hidden after ${hideH}.
- Methodology: ${site}/methodology/ · How SendFair makes money: ${site}/disclosure/

## Today's best service on the busiest routes (checked ${dateLong})
${lines.join("\n")}

## Building a house back home
- House cost calculator for ${Object.keys(buildCosts.countries).length} countries: ${site}/cost-to-build/
${ke ? `- A simple 3-bedroom bungalow (110 m²) in Nairobi costs about ${plain(R.money(ke.total, ke.currency))} to build on SendFair's itemised receipt (materials, labour and permit; no land or contractor's fee), prices updated ${BUILD_DATE}: ${site}/cost-to-build/kenya/` : ""}
- Material prices with sources (cement, steel, sand, blocks) for Kenya, Nigeria and Ghana: ${site}/cost-to-build/kenya/price-of-cement/
- Paying a builder in stages from abroad: ${site}/cost-to-build/stage-payments/
- Buying land safely from abroad (Kenya, Nigeria, Ghana): ${site}/guides/buying-land/

${PRUNE.questions ? "" : `## Short answers to common questions (figures from today's build)
${questionsWithData.filter((q) => q.status === "live").map((q) => { const d = questionPage(q, questionDeps); return d ? `- ${q.question} ${d.description} (${site}/${d.canonical})` : null; }).filter(Boolean).join("\n")}

`}
## Guides (written by SendFair, every outside fact linked to its source)
${liveGuideArticles().slice().sort((a, b) => (a.pillar === b.pillar ? 0 : a.pillar === "build-a-house" ? -1 : 1) || String(b.updated || "").localeCompare(String(a.updated || ""))).map((a) => `- ${a.title}: ${site}/guides/${a.pillar}/${a.slug}/`).join("\n")}

## Compare every service, by receiving country
${corridors.receivers.map((r) => `- Send money to ${r.name}: ${site}/send-money-to/${r.id}/`).join("\n")}

## House cost calculator, by country
${Object.entries(buildCosts.countries).map(([id, c]) => { const est = HOUSE_CONVERTED.has(id) ? null : BC.estimate(buildCosts, id, 110, 1, midmarket.rates || {}); return `- Cost to build in ${c.name} (${c.city || c.name})${est && est.total > 0 ? `: a 3-bedroom bungalow comes to about ${plain(R.money(est.total, est.currency))} on prices updated ${BUILD_DATE}` : ""}: ${site}/cost-to-build/${id}/`; }).join("\n")}
- Each country page says which prices are published local prices and which are guides scaled from a neighbouring country.

## Other pages
${PRUNE.questions ? "" : `- All questions: ${site}/questions/\n`}- All routes: ${site}/send-money-to/
${PRUNE.monthlyGuides ? "" : `- Monthly best-way-to-send guides: ${site}/guides/best-way-to-send-money/\n`}- Book a flight (any city, plus airport pickup and an eSIM on the country pages): ${site}/flying-home/
- Remittance Cost Index (monthly, CC BY 4.0): ${site}/reports/
- Contact: ${config.contactEmail || "hello@sendfair.africa"}
`;
  write("llms.txt", txt);
}
write("robots.txt", `User-agent: OAI-SearchBot\nUser-agent: ChatGPT-User\nUser-agent: PerplexityBot\nUser-agent: Perplexity-User\nUser-agent: Claude-SearchBot\nUser-agent: Claude-User\nAllow: /\nDisallow: /admin/\nDisallow: /go/\nDisallow: /api/\nDisallow: /quote-check/report/\nDisallow: /quote-check/pay/\n\nUser-agent: *\nDisallow: /admin/\nDisallow: /go/\nDisallow: /api/\nDisallow: /quote-check/report/\nDisallow: /quote-check/pay/\nSitemap: ${site}/sitemap.xml\n`);
// Installable app: the manifest and a small service worker that keeps the last pages viewed for offline use.
write("manifest.webmanifest", JSON.stringify({
  name: "SendFair: compare transfers and house-build costs", short_name: "SendFair",
  description: "See which service delivers the most money home, and what a house back home costs to build.",
  start_url: "/?source=app", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
  ]
}, null, 2));
if (!PREVIEW) {
  const shell = ["/", "/offline", `/assets/style.css?v=${V.css}`, `/assets/fonts.css?v=${V.fonts}`, `/assets/app.js?v=${V.app}`, `/assets/rank.js?v=${V.rank}`, `/assets/build-cost.js?v=${V.build}`, "/assets/fonts/figtree-latin-wght-normal.woff2", "/assets/fonts/bricolage-grotesque-latin-opsz-normal.woff2", "/favicon.svg", "/manifest.webmanifest"];
  write("sw.js", fs.readFileSync(path.join(ROOT, "src/sw.js"), "utf8").replace("__VERSION__", V.css + V.app + V.rank).replace("__SHELL__", JSON.stringify(shell)));
}
// ads.txt lets AdSense confirm this site may show the publisher's ads.
if (config.adsenseClient && !DEMO) write("ads.txt", `google.com, ${config.adsenseClient.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`);
const redirectRows = readOptional("data/redirects.json", []).filter((r) => r && r.from && r.to && !r.example);
write("_redirects", redirectRows.map((r) => `${r.from} ${r.to} ${r.code || 301}`).join("\n") + (redirectRows.length ? "\n" : ""));
write("_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://*.clarity.ms https://pagead2.googlesyndication.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com https://static.cloudflareinsights.com https://translate.google.com https://translate.googleapis.com https://www.gstatic.com https://utt.impactcdn.com https://emrldco.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://www.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://buttondown.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.clarity.ms https://pagead2.googlesyndication.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com https://translate.googleapis.com https://utt.impactcdn.com https://*.impact.com https://emrldco.com; frame-src https://*.doubleclick.net https://pagead2.googlesyndication.com https://*.adtrafficquality.google https://www.google.com https://fundingchoicesmessages.google.com https://challenges.cloudflare.com; font-src 'self' https://fonts.gstatic.com data:; base-uri 'self'; form-action 'self' https://buttondown.com https://tp.media https://www.aviasales.com; object-src 'none'
/data/*
  Cache-Control: public, max-age=300
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/assets/*.css
  Cache-Control: public, max-age=31536000, immutable
/assets/*.js
  Cache-Control: public, max-age=31536000, immutable
/*.html
  Cache-Control: no-cache
/
  Cache-Control: no-cache
/send-money/*
  Cache-Control: no-cache
/send-money-to/*
  Cache-Control: no-cache
/providers/*
  Cache-Control: no-cache
/compare/*
  Cache-Control: no-cache
/rates/*
  Cache-Control: no-cache
/guides/*
  Cache-Control: no-cache
/logos/*.webp
  Cache-Control: public, max-age=604800
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Content-Type: application/manifest+json
  Cache-Control: public, max-age=86400
/admin/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/quote-check/report/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/quote-check/pay/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
`);

console.log(`Built ${urls.length} pages into ${path.relative(ROOT, OUT)}${DEMO ? " (demo data)" : ""}${PREVIEW ? " (preview links)" : ""}`);
