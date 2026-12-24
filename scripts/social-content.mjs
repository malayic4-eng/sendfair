// Builds the day's reels-first social plan from the same data and ranking as the site.
// One Reel every day; an image post only on the configured weekdays and only when there is a reason.
// Every number here is the exact figure the route page shows.
import fs from "node:fs";
import { mergeScraped } from "./merge-scraped.mjs";
import { createRequire } from "node:module";
import { pickTemplate } from "./social-weights.mjs";
const require = createRequire(import.meta.url);
const R = require("../src/rank.js");
const BC = require("../src/build-cost.js");

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const config = read("config.json");
const corridors = read("data/corridors.json");
const quotes = mergeScraped(read("data/quotes.json"), process.cwd());
const history = read("data/history.json");
const providers = read("data/providers.json").providers;
const buildCosts = read("data/build-costs.json");
const regional = read("data/regional-factors.json");
const schedule = read("data/social/schedule.json");
// Weekly performance weights (scripts/social-weekly.mjs); absent = the plain rotation.
let weights = null;
try { weights = read("data/social/weights.json"); } catch {}
const tags = read("data/social/hashtags.json");
const midmarket = read("data/midmarket.json");
try { const ov = read("data/mid-overrides.json"); if (ov && ov.rates && Date.now() - new Date(ov.updatedAt).getTime() < 36 * 3600000) Object.assign(midmarket.rates, ov.rates); } catch {}
let feed = { routes: {} };
try { feed = read("data/wise-feed.json"); } catch {}
const pmap = Object.fromEntries(providers.map((p) => [p.id, p]));
const site = (config.siteUrl || "https://sendfair.africa").replace(/\/$/, "");
const WDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function nairobiDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: schedule.timezone || "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
// The day a post belongs to. GitHub starts scheduled runs late (up to 6.5 hours seen in Dec 2026),
// so the evening run sometimes starts after midnight Nairobi time. On 21 Dec 2026 it started at
// 02:16 Nairobi, took 22 Dec's slot, and the 22 Dec evening run then had nothing new to post.
// A scheduled run that starts before noon Nairobi time is the previous evening's run, so it posts
// under the previous day. Manual runs keep the calendar day.
export function postDate(now = new Date(), event = process.env.GITHUB_EVENT_NAME) {
  const tz = schedule.timezone || "Africa/Nairobi";
  if (event === "schedule") {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
    if (hour < 12) return nairobiDate(new Date(new Date(now).getTime() - 12 * 3600000));
  }
  return nairobiDate(now);
}
function weekdayKey(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return WDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
function dayIndex(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000);
}
const money = (v, cur) => `${cur} ${Number(v).toLocaleString("en", { maximumFractionDigits: v >= 1000 ? 0 : 2, minimumFractionDigits: v >= 1000 ? 0 : 2 })}`;
const SEND_SYMBOL = { GBP: "£", USD: "$", CAD: "C$", AUD: "A$", EUR: "€" };
const sendMoney = (v, cur) => `${SEND_SYMBOL[cur] || cur + " "}${Number(v).toLocaleString("en")}`;
const pct = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
const routeParts = (route) => {
  const [sid, rid] = route.split("-");
  const s = corridors.senders.find((x) => x.id === sid), r = corridors.receivers.find((x) => x.id === rid);
  return s && r ? { s, r } : null;
};
const routePage = (route) => { const [sid, rid] = route.split("-"); return `${site}/send-money/${sid}-to-${rid}/`; };
const linkFor = (route, ref) => `${routePage(route)}?ref=${ref}`;
// Links stay out of the Facebook and Instagram post text: Facebook shows posts with an outside link
// to fewer people, and Instagram captions can't hold a clickable link. Facebook gets the link in the
// first comment (social-publish.mjs), Instagram points to the link in the bio. TikTok keeps the plain
// link, and YouTube (descriptions can hold links) gets the full one.
export const IG_LINK_TEXT = "link in bio 🔗";
export const FB_LINK_TEXT = "link in the first comment 👇";
const withRef = (url, ref) => `${url}?ref=${ref}`;
const linksFor = (url) => ({ instagram: withRef(url, "ig"), facebook: withRef(url, "fb"), tiktok: withRef(url, "tt"), youtube: withRef(url, "yt") });

function rowsFor(route, amount, payout = "all") {
  const p = routeParts(route);
  if (!p) return null;
  const mid = R.midRate(midmarket, p.s.currency, p.r.currency);
  const rows = R.rank({ ...R.routeOpts(corridors, feed, route), list: (quotes.quotes || {})[route] || [], providers: pmap, amount, payout, mid, now: Date.now(), staleH: config.staleAfterHours || 36, hideH: config.hideAfterHours || 72 }).filter((x) => !x.stale);
  return rows.length ? { p, mid, rows } : null;
}

function trend(route, days) {
  const d = history.days || {};
  const dates = Object.keys(d).sort().slice(-days);
  const pts = dates.map((x) => ({ d: x, v: (d[x] || {})[route] })).filter((x) => x.v && (x.v.mid || x.v.best));
  if (pts.length < 2) return null;
  const first = pts[0].v.mid || pts[0].v.best / pts[0].v.amount;
  const last = pts[pts.length - 1].v.mid || pts[pts.length - 1].v.best / pts[pts.length - 1].v.amount;
  if (!first || !last) return null;
  return { first, last, pct: (last / first - 1) * 100, from: pts[0].d, to: pts[pts.length - 1].d };
}

function bestChanged(route, days = 7) {
  const d = history.days || {};
  const dates = Object.keys(d).sort().slice(-days);
  const old = dates.length ? (d[dates[0]] || {})[route] : null;
  const today = rowsFor(route, (config.defaultAmounts || {})[routeParts(route)?.s.currency] || 250);
  if (!old || !old.by || !old.by.length || !today) return false;
  return !old.by.includes(today.rows[0].p.id);
}

const hashtagsFor = (r, extra = []) => [...(tags.generic || []), ...(tags[r.id] || []), ...extra].slice(0, 5).join(" ");

// Every receiving country takes a turn, ordered so neighbours and the same region don't follow each
// other. Each is paired with where most of its diaspora sends from, alternating each time round.
const REEL_ORDER = ["kenya", "nigeria", "ghana", "southafrica", "senegal", "uganda", "zimbabwe", "morocco", "ethiopia", "cameroon", "tanzania", "ivorycoast", "zambia", "egypt", "rwanda", "mali", "drc"];
const REEL_SENDERS = {
  kenya: ["uk", "us"], nigeria: ["uk", "us", "canada"], ghana: ["uk", "us"], southafrica: ["uk", "australia"],
  senegal: ["europe", "us"], uganda: ["uk", "us"], zimbabwe: ["uk", "australia"], morocco: ["europe", "canada"],
  ethiopia: ["us", "canada"], cameroon: ["europe", "us"], tanzania: ["uk", "us"], ivorycoast: ["europe", "us"],
  zambia: ["uk", "us"], egypt: ["us", "europe"], rwanda: ["europe", "uk"], mali: ["europe", "us"], drc: ["europe", "canada"]
};
// Daily country rotation: no country repeats until all 17 have had a Reel. The order comes from
// what was actually posted (data/social/log.json), so a skipped day, a re-run or a template that
// can't use a country never breaks the cycle. Kenya, Nigeria and Ghana lead each new cycle.
let PLAN_DATE = "";
const CORE_COUNTRIES = new Set(["kenya", "nigeria", "ghana", "uganda", "zimbabwe"]); // material reels lead with two of these
export function countryOfRoute(route) {
  const parts = String(route || "").split("-");
  if (parts[1] === "material") return null; // material reels compare four countries; they don't use a turn
  // "uk-kenya" (sender-receiver), "kenya-country", "kenya-nairobi" (house city), "nigeria-quote-check".
  // Until 9 Dec 2026 city routes like "kenya-nairobi" weren't counted, so Kenya repeated on house days.
  if (REEL_ORDER.includes(parts[1])) return parts[1];
  return REEL_ORDER.includes(parts[0]) ? parts[0] : null;
}
export function rotationState() {
  let log = { attempts: [] };
  try { log = read("data/social/log.json"); } catch {}
  const byDate = new Map();
  for (const a of log.attempts || []) {
    if (a.status !== "posted" || !["reel", "carousel", "image"].includes(a.type) || !a.date) continue;
    if (PLAN_DATE && a.date >= PLAN_DATE) continue;
    const cid = countryOfRoute(a.route);
    if (!cid) continue;
    if (!byDate.has(a.date)) byDate.set(a.date, new Set());
    byDate.get(a.date).add(cid); // every country posted that day uses its turn (reposts/two Reels in a day)
  }
  const done = new Set();
  let cycles = 0;
  for (const d of [...byDate.keys()].sort()) {
    for (const cid of byDate.get(d)) done.add(cid);
    if (REEL_ORDER.every((c) => done.has(c))) { done.clear(); cycles++; }
  }
  // Countries still due this cycle first (in REEL_ORDER), then the rest as a fallback.
  const order = [...REEL_ORDER.filter((c) => !done.has(c)), ...REEL_ORDER.filter((c) => done.has(c))];
  return { order, cycles, done: [...done] };
}
export const REEL_ROTATION = REEL_ORDER;
function reelRoute(index, needRows = 3) {
  const { order, cycles } = rotationState();
  for (const cid of order) {
    const prefs = REEL_SENDERS[cid] || ["uk"];
    const turn = cycles % prefs.length;
    const senders = [...new Set([...prefs.slice(turn), ...prefs.slice(0, turn), ...corridors.senders.map((x) => x.id)])];
    for (const sid of senders) {
      const route = `${sid}-${cid}`;
      const p = routeParts(route);
      if (!p) continue;
      const data = rowsFor(route, (config.defaultAmounts || {})[p.s.currency] || 250);
      if (data && data.rows.length >= needRows) return route;
    }
  }
  return (config.priorityRoutes || [])[0];
}
// Weekly long video: for each of the 17 countries, the first sender (in REEL_SENDERS order, then any)
// with at least three ranked services at the default amount, and its top three, lowest and the gap.
export function weeklyData() {
  const out = [];
  for (const cid of REEL_ORDER) {
    const senders = [...new Set([...(REEL_SENDERS[cid] || []), ...corridors.senders.map((x) => x.id)])];
    const pick = (need) => { for (const sid of senders) { const route = `${sid}-${cid}`; const p = routeParts(route); if (!p) continue; const d = rowsFor(route, (config.defaultAmounts || {})[p.s.currency] || 250); if (d && d.rows.length >= need) return route; } return null; };
    const chosen = pick(3) || pick(2);
    for (const sid of chosen ? [chosen.split("-")[0]] : []) {
      const route = `${sid}-${cid}`;
      const p = routeParts(route);
      const amount = (config.defaultAmounts || {})[p.s.currency] || 250;
      const data = rowsFor(route, amount);
      const { rows } = data;
      const top = rows[0], lowest = rows[rows.length - 1];
      const row = (x) => ({ id: x.p.id, name: x.p.name, gets: x.gets, value: money(x.gets, p.r.currency) });
      out.push({
        cid, route, from: p.s.short, fromLabel: p.s.label, to: p.r.name, amount, send: sendMoney(amount, p.s.currency), currency: p.s.currency, receiveCurrency: p.r.currency,
        top: rows.slice(0, 3).map(row), lowest: row(lowest), count: rows.length, gap: money(top.gets - lowest.gets, p.r.currency),
        link: `${routePage(route)}?ref=yt`, providers: rows.map((x) => ({ id: x.p.id, name: x.p.name }))
      });
      break;
    }
  }
  return { checkDate: (quotes.updatedAt || new Date().toISOString()).slice(0, 10), countries: out };
}
// House reels follow the same country order: the main city where we have city factors, else the country.
const HOUSE_MAIN_CITY = { kenya: ["nairobi", "Nairobi"], nigeria: ["lagos", "Lagos"], ghana: ["accra", "Accra"], uganda: ["kampala", "Kampala"] };
function houseCity(index) {
  const cid = rotationState().order[0];
  const r = corridors.receivers.find((x) => x.id === cid);
  const c = HOUSE_MAIN_CITY[cid];
  return c ? { cid, city: c[0], label: c[1], country: r.name } : { cid, city: "country", label: r.name, country: r.name };
}

function houses(city) {
  const house = (buildCosts.houses || []).find((h) => h.id === "3") || { m2: 110 };
  const factor = (((regional.countries || {})[city.cid] || {}).cities || {})[city.city]?.factor || 1;
  const est = (finish) => BC.regionalEstimate(buildCosts, city.cid, house.m2, 1, midmarket.rates || {}, {}, { finish }, factor);
  const eco = est("economy"), std = est("standard"), lux = est("luxury");
  if (!std || !(std.total > 0)) return null;
  return { city, house, eco, std, lux, factor, checked: buildCosts.updated };
}

// Material price of the week: one building material across four countries, from the same listed
// prices as the house calculator and the material-prices page (BC.priceOf). Only prices the country
// lists itself ("quoted"); guides scaled from another country are left out. Dollar figures use the
// same mid-market rates as the site and are labelled "about".
const MATERIALS = [
  { key: "cement", name: "cement", what: "a 50kg bag of cement", unit: "a bag" },
  { key: "steel", name: "steel bar", what: "a kilo of steel bar (rebar)", unit: "a kg" },
  { key: "blocks", name: "concrete blocks", what: "one concrete block", unit: "a block", note: "Block sizes differ a little by country." }
];
const priceStr = (v, cur) => `${cur} ${Number(v).toLocaleString("en", Number.isInteger(v) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usdStr = (v) => `$${Number(v).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function materialPrices(visit) {
  const mat = MATERIALS[visit % MATERIALS.length];
  const rates = midmarket.rates || {};
  const listed = REEL_ORDER.map((cid) => {
    const c = (buildCosts.countries || {})[cid];
    if (!c) return null;
    const pr = BC.priceOf(buildCosts, cid, mat.key, rates);
    const fx = R.midRate(midmarket, c.currency, "USD");
    if (!pr || !pr.quoted || !(pr.price > 0) || !fx) return null;
    return { cid, country: c.name, currency: c.currency, price: pr.price, usd: pr.price * fx, source: pr.source || "" };
  }).filter(Boolean);
  if (listed.length < 4) return null;
  // Each time the template comes round for this material it moves on: two of the biggest-audience
  // countries that list their own price (Kenya, Nigeria, Ghana, Uganda, Zimbabwe) plus two others.
  const round = Math.floor(visit / MATERIALS.length);
  const core = listed.filter((x) => CORE_COUNTRIES.has(x.cid)), rest = listed.filter((x) => !CORE_COUNTRIES.has(x.cid));
  const take = (arr, n, start) => Array.from({ length: Math.min(n, arr.length) }, (_, i) => arr[(start + i) % arr.length]);
  const nCore = Math.min(2, core.length);
  let pick = [...take(core, nCore, round * 2), ...take(rest, 4 - nCore, round * 2)];
  if (pick.length < 4) pick = [...pick, ...take(listed.filter((x) => !pick.includes(x)), 4 - pick.length, 0)];
  pick = pick.slice(0, 4).sort((a, b) => a.usd - b.usd);
  return { mat, rows: pick };
}

const TIPS = [
  { key: "hidden-fee", text: "A 'no fee' service can still cost more, because the fee is hidden in the rate.", title: "'No fee' can still cost more" },
  { key: "speed", text: "Mobile money often lands in minutes; a bank deposit can take a day. Compare both.", title: "Mobile money or bank deposit?" },
  { key: "cash", text: "Cash pickup can be right for someone without a bank account, but check the fee before you send.", title: "Cash pickup? Check the fee first" },
  { key: "compare", text: "The service at the top of a comparison is not always the cheapest for every amount. Check yours.", title: "The top service isn't always cheapest" }
];

function buildReel(template, dateStr, index) {
  // How many times this template has come round: rotates tips and materials through their whole lists.
  const visit = Math.floor(index / Math.max(1, (schedule.templates || []).length));
  if (template === "material") {
    const mp = materialPrices(visit);
    if (!mp) return null;
    const { mat, rows } = mp;
    const url = `${site}/cost-to-build/material-prices/`;
    const lead = rows[0].cid;
    const about = (x) => x.currency === "USD" ? "" : ` (about ${usdStr(x.usd)})`;
    const list = rows.map((x) => `${x.country} ${priceStr(x.price, x.currency)}${about(x)}`).join(", ");
    const cheap = rows[0], dear = rows[rows.length - 1];
    // Equal to the cent counts as a tie, so the caption never names one winner between equal prices.
    const names = (arr) => arr.length > 1 ? `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}` : arr[0];
    const low = rows.filter((x) => usdStr(x.usd) === usdStr(cheap.usd)).map((x) => x.country);
    const high = rows.filter((x) => usdStr(x.usd) === usdStr(dear.usd)).map((x) => x.country);
    const sum = low.length === rows.length ? "In dollars, all four cost about the same." : `In dollars, ${names(low)} ${low.length > 1 ? "are" : "is"} the cheapest of these four and ${names(high)} the dearest.`;
    const tagsM = hashtagsFor({ id: "house" });
    const fb = (link) => `What ${mat.what} costs today: ${list}. ${sum}${mat.note ? " " + mat.note : ""} Every price with its source: ${link}\n\n${tagsM}`;
    return {
      template, route: `${lead}-material-${mat.key}`, from: mat.name, to: cheap.country, amount: 0, currency: "USD", receiveCurrency: "USD",
      material: mat.name, countries: rows.map((x) => x.cid),
      // Lead with the numbers (a gap between countries stops the scroll); a plain question only when all cost the same.
      hook: usdStr(cheap.usd) === usdStr(dear.usd) ? `What does ${mat.what} cost?` : `${mat.what[0].toUpperCase() + mat.what.slice(1)}: ${usdStr(cheap.usd)} in ${cheap.country}, ${usdStr(dear.usd)} in ${dear.country}`,
      ytHook: `${mat.name[0].toUpperCase() + mat.name.slice(1)}: ${rows.map((x) => x.country).join(" vs ")}`,
      numbers: rows.map((x) => ({ label: x.currency === "USD" ? x.country : `${x.country} · about ${usdStr(x.usd)}`, value: priceStr(x.price, x.currency), final: x.price, usd: x.usd, cid: x.cid })),
      checkedAt: buildCosts.updated + "T00:00:00Z", checkDate: buildCosts.updated,
      links: linksFor(url),
      captions: {
        instagram: `What ${mat.what} costs today: ${list}. ${sum}${mat.note ? " " + mat.note : ""} Every price with its source: ${IG_LINK_TEXT}\n\n${tagsM}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `${mat.what[0].toUpperCase() + mat.what.slice(1)}: ${rows.map((x) => `${x.country} ${priceStr(x.price, x.currency)}`).join(", ")}. Sources: ${url}?ref=tt\n\n${tagsM}`,
        youtube: fb(`${url}?ref=yt`)
      },
      hashtags: tagsM
    };
  }
  if (template === "school-fees") return schoolFeesReel();
  if (template === "quote-check") return quoteCheckReel();
  if (template === "wallet") return walletReel();
  const route = reelRoute(index);
  const p = routeParts(route);
  if (!p) return null;
  const amount = config.defaultAmounts[p.s.currency] || 250;
  const data = rowsFor(route, amount);
  if (!data) return null;
  const { rows } = data;
  const top = rows[0], second = rows[1], lowest = rows[rows.length - 1];
  const checkedAt = quotes.updatedAt || new Date().toISOString();
  const checkDate = (quotes.updatedAt || "").slice(0, 10);
  const commonTags = hashtagsFor(p.r);

  if (template === "route") {
    const gap = top.gets - lowest.gets;
    const fb = (link) => `Sending ${sendMoney(amount, p.s.currency)} to ${p.r.name}? ${top.p.name} pays the most today: ${money(top.gets, p.r.currency)}, against ${money(lowest.gets, p.r.currency)} at the lowest. Compare your own amount: ${link}\n\n${commonTags}`;
    return {
      template, route, from: p.s.short, to: p.r.name, amount, currency: p.s.currency, receiveCurrency: p.r.currency,
      hook: `Sending ${sendMoney(amount, p.s.currency)} to ${p.r.name}?`,
      numbers: [
        { label: `Best: ${top.p.name}`, value: money(top.gets, p.r.currency), final: top.gets },
        ...(second ? [{ label: `Second: ${second.p.name}`, value: money(second.gets, p.r.currency), final: second.gets }] : []),
        { label: `Lowest: ${lowest.p.name}`, value: money(lowest.gets, p.r.currency), final: lowest.gets },
        { label: `Extra with ${top.p.name}`, value: money(gap, p.r.currency), final: gap }
      ],
      checkedAt, checkDate,
      links: linksFor(routePage(route)),
      captions: {
        instagram: `Sending ${sendMoney(amount, p.s.currency)} to ${p.r.name}? ${top.p.name} pays the most today: ${money(top.gets, p.r.currency)}. The lowest of the services we checked pays ${money(lowest.gets, p.r.currency)} — a ${money(gap, p.r.currency)} gap. Compare yours: ${IG_LINK_TEXT}\n\n${commonTags}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `Sending ${sendMoney(amount, p.s.currency)} to ${p.r.name}? The best pays ${money(top.gets, p.r.currency)} today. Compare yours: ${linkFor(route, "tt")}\n\n${commonTags}`,
        youtube: fb(linkFor(route, "yt"))
      },
      hashtags: commonTags
    };
  }

  if (template === "best-vs-average") {
    const avgGets = rows.reduce((a, x) => a + x.gets, 0) / rows.length;
    const avgCost = rows.reduce((a, x) => a + Math.max(0, 1 - x.gets / (amount * (data.mid || 1))), 0) / rows.length;
    const extra = top.gets - avgGets;
    const fb = (link) => `The average total cost on ${p.s.label} to ${p.r.name} today is ${(avgCost * 100).toFixed(1)}%. ${top.p.name} pays the most: ${money(top.gets, p.r.currency)}, about ${money(extra, p.r.currency)} more than the average. Compare your own amount: ${link}\n\n${commonTags}`;
    return {
      template, route, from: p.s.short, to: p.r.name, amount, currency: p.s.currency, receiveCurrency: p.r.currency,
      hook: `What does ${sendMoney(amount, p.s.currency)} to ${p.r.name} really cost?`,
      numbers: [
        { label: "Average cost", value: `${(avgCost * 100).toFixed(1)}%`, final: avgCost * 100 },
        { label: `Best: ${top.p.name}`, value: money(top.gets, p.r.currency), final: top.gets },
        { label: "Extra vs average", value: money(extra, p.r.currency), final: extra }
      ],
      checkedAt, checkDate,
      links: linksFor(routePage(route)),
      captions: {
        instagram: `The average total cost on ${p.s.label} to ${p.r.name} today is ${(avgCost * 100).toFixed(1)}%. ${top.p.name} is the best: ${money(top.gets, p.r.currency)}, about ${money(extra, p.r.currency)} more than the average. Compare yours: ${IG_LINK_TEXT}\n\n${commonTags}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `Average cost: ${(avgCost * 100).toFixed(1)}%. Best: ${top.p.name} at ${money(top.gets, p.r.currency)}. Compare yours: ${linkFor(route, "tt")}\n\n${commonTags}`,
        youtube: fb(linkFor(route, "yt"))
      },
      hashtags: commonTags
    };
  }

  if (template === "house") {
    const city = houseCity(index);
    const h = houses(city);
    if (!h) return null;
    const url = city.city === "country" ? `${site}/cost-to-build/${city.cid}/3-bedroom/` : `${site}/cost-to-build/${city.cid}/${city.city}/3-bedroom/`;
    const fb = (link) => `A 3-bedroom house in ${city.label}: economy ${money(h.eco.total, h.eco.currency)}, standard ${money(h.std.total, h.std.currency)}, luxury ${money(h.lux.total, h.lux.currency)}. See every line: ${link}\n\n${hashtagsFor({ id: "house" })}`;
    return {
      template, route: `${city.cid}-${city.city}`, from: city.label, to: city.country, amount: 0, currency: "XOF", receiveCurrency: h.std.currency,
      // A real number in the first second, then a question aimed at the viewer's own build.
      hook: `3-bedroom in ${city.label} from ${h.eco.total >= 1e6 ? `${h.eco.currency} ${(h.eco.total / 1e6).toFixed(1).replace(/\.0$/, "")}M` : money(h.eco.total, h.eco.currency)}. Is yours costing more?`,
      ytHook: `A 3-bedroom house in ${city.label}`,
      numbers: [
        { label: "Economy", value: money(h.eco.total, h.eco.currency), final: h.eco.total },
        { label: "Standard", value: money(h.std.total, h.std.currency), final: h.std.total },
        { label: "Luxury", value: money(h.lux.total, h.lux.currency), final: h.lux.total }
      ],
      checkedAt: h.checked + "T00:00:00Z", checkDate: h.checked,
      links: linksFor(url),
      captions: {
        instagram: `A 3-bedroom house in ${city.label}: economy ${money(h.eco.total, h.eco.currency)}, standard ${money(h.std.total, h.std.currency)}, luxury ${money(h.lux.total, h.lux.currency)}. Itemised receipt, no land or contractor fee: ${IG_LINK_TEXT}\n\n${hashtagsFor({ id: "house" })}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `3-bedroom in ${city.label}: ${money(h.std.total, h.std.currency)} standard. Full receipt: ${url}?ref=tt\n\n${hashtagsFor({ id: "house" })}`,
        youtube: fb(`${url}?ref=yt`)
      },
      hashtags: hashtagsFor({ id: "house" })
    };
  }

  if (template === "tip") {
    const tip = TIPS[visit % TIPS.length];
    const gap = top.gets - lowest.gets;
    const fb = (link) => `${tip.text} On ${p.s.label} to ${p.r.name} today the gap is ${money(gap, p.r.currency)}. Compare your own amount: ${link}\n\n${hashtagsFor(p.r, tags.tip || [])}`;
    return {
      template, route, from: p.s.short, to: p.r.name, amount, currency: p.s.currency, receiveCurrency: p.r.currency,
      hook: tip.text,
      ytHook: `${tip.title} (${p.s.label} to ${p.r.name})`,
      numbers: [
        { label: "Best", value: money(top.gets, p.r.currency), final: top.gets },
        { label: "Lowest", value: money(lowest.gets, p.r.currency), final: lowest.gets },
        { label: "Difference", value: money(gap, p.r.currency), final: gap }
      ],
      checkedAt, checkDate,
      links: linksFor(routePage(route)),
      captions: {
        instagram: `${tip.text} On ${p.s.label} to ${p.r.name} today the gap between the best and lowest is ${money(gap, p.r.currency)}. Compare yours: ${IG_LINK_TEXT}\n\n${hashtagsFor(p.r, tags.tip || [])}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `${tip.text} Gap today: ${money(gap, p.r.currency)}. Compare yours: ${linkFor(route, "tt")}\n\n${hashtagsFor(p.r, tags.tip || [])}`,
        youtube: fb(linkFor(route, "yt"))
      },
      hashtags: hashtagsFor(p.r, tags.tip || [])
    };
  }

  // rate-move
  const t = trend(route, 7);
  const changed = bestChanged(route);
  const eligible = (t && Math.abs(t.pct) >= (schedule.rateMoveThresholdPct || 1)) || changed;
  if (!eligible) return null;
  const moved = changed ? "The best service changed" : `The ${p.s.currency} to ${p.r.currency} rate moved ${pct(t.pct)}`;
  const fb = (link) => `${moved} this week. ${top.p.name} pays the most today: ${money(top.gets, p.r.currency)}. Compare your own amount: ${link}\n\n${commonTags}`;
  return {
    template, route, from: p.s.short, to: p.r.name, amount, currency: p.s.currency, receiveCurrency: p.r.currency,
    hook: changed ? "The best service changed this week" : `The rate moved ${pct(t.pct)} this week`,
    numbers: [
      ...(t ? [{ label: "This week", value: pct(t.pct), final: t.pct }] : []),
      { label: `Best: ${top.p.name}`, value: money(top.gets, p.r.currency), final: top.gets }
    ],
    checkedAt, checkDate,
    links: linksFor(routePage(route)),
    captions: {
      instagram: `${moved} this week. ${top.p.name} pays the most today: ${money(top.gets, p.r.currency)}. Compare yours: ${IG_LINK_TEXT}\n\n${commonTags}`,
      facebook: fb(FB_LINK_TEXT),
      youtube: fb(linkFor(route, "yt")),
      tiktok: `${changed ? "Best service changed" : `Rate moved ${pct(t.pct)}`}. ${top.p.name}: ${money(top.gets, p.r.currency)}. ${linkFor(route, "tt")}\n\n${commonTags}`
    },
    hashtags: commonTags
  };
}

// ---- More services (21 Nov 2026): school fees, mobile money, quote checks. Same data as the site.
const SCHOOL_FEES = read("data/school-fees.json");
const SCHOOL_ORDER = ["kenya", "nigeria", "ghana", "uganda"];
const walletsOf = (r) => String((r.payout || {}).mobile || "").replace(/^Wallets such as /, "").split(/,| and /).map((x) => x.trim()).filter((w) => w && !/linked/i.test(w));
// Owner's rule (22 Nov 2026): these Reels follow the country rotation too, so they only use a country
// still due this cycle and they use its turn. If no due country has the data, the day falls back.
function dueCountries() { const { order, done } = rotationState(); return order.filter((c) => !done.includes(c)); }
function schoolFeesReel() {
  for (const cid of dueCountries().filter((c) => SCHOOL_ORDER.includes(c))) {
    const r = corridors.receivers.find((x) => x.id === cid);
    const fees = SCHOOL_FEES[cid];
    if (!r || !fees) continue;
    const fee = fees[1];
    const lines = [];
    for (const s of corridors.senders) {
      const route = `${s.id}-${cid}`;
      const d = rowsFor(route, config.defaultAmounts[s.currency] || 250);
      if (!d) continue;
      const top = d.rows[0];
      if (!top || !top.ev || !(top.ev.rate > 0)) continue;
      const need = fee / top.ev.rate + (top.ev.fee || 0);
      lines.push({ s, top, need });
    }
    if (lines.length < 2) continue;
    const use = lines.sort((a, b) => (b.s.id === "uk") - (a.s.id === "uk") || (b.s.id === "us") - (a.s.id === "us")).slice(0, 3);
    const url = `${site}/school-fees/${cid}/`;
    const feeStr = money(fee, r.currency);
    const list = use.map((x) => `from ${x.s.short} about ${sendMoney(Math.ceil(x.need), x.s.currency)} with ${x.top.p.name}`).join(", ");
    const tagsS = hashtagsFor(r);
    const fb = (link) => `School fees in ${r.name}: to cover ${feeStr} today you'd send ${list}, fee included. Pay the school's own account with the admission number as the reference. Every amount: ${link}\n\n${tagsS}`;
    const checkDate = (quotes.updatedAt || "").slice(0, 10);
    return {
      template: "school-fees", route: `${cid}-country-school-fees`, from: r.name, to: r.name, amount: fee, currency: r.currency, receiveCurrency: r.currency,
      hook: `How much to send for ${feeStr} school fees?`,
      ytHook: `School fees in ${r.name}: what to send for ${feeStr}`,
      numbers: [
        { label: "Fee to cover", value: feeStr, final: fee },
        ...use.map((x) => ({ label: `From ${x.s.short}: ${x.top.p.name}`, value: sendMoney(Math.ceil(x.need), x.s.currency), final: Math.ceil(x.need) }))
      ],
      checkedAt: quotes.updatedAt || new Date().toISOString(), checkDate,
      links: linksFor(url),
      captions: {
        instagram: `School fees in ${r.name}: to cover ${feeStr} today you'd send ${list}, fee included. Pay the school directly, with the admission number as the reference. Every amount: ${IG_LINK_TEXT}\n\n${tagsS}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `${feeStr} school fees in ${r.name}: send ${list}. ${url}?ref=tt\n\n${tagsS}`,
        youtube: fb(`${url}?ref=yt`)
      },
      hashtags: tagsS
    };
  }
  return null;
}
// "Is your builder's quote fair?": the listed prices a quote is most often checked against, for one
// country's main city. Leads to the Quote Check waiting list.
const QUOTE_ITEMS = [["cement", "Cement, 50kg bag"], ["steel", "Steel bar, per kg"], ["blocks", "Building block, each"], ["mason", "Mason, per day"]];
function quoteCheckReel() {
  const rates = midmarket.rates || {};
  for (const cid of dueCountries()) {
    const c = (buildCosts.countries || {})[cid];
    const r = corridors.receivers.find((x) => x.id === cid);
    if (!c || !r) continue;
    const rows = QUOTE_ITEMS.map(([key, label]) => { const pr = BC.priceOf(buildCosts, cid, key, rates); return pr && pr.quoted && pr.price > 0 ? { label, value: priceStr(pr.price, c.currency), final: pr.price } : null; }).filter(Boolean);
    if (rows.length < 3) continue;
    const city = (HOUSE_MAIN_CITY[cid] || [null, c.city && !/national|^$/i.test(c.city) ? c.city : r.name])[1];
    const url = `${site}/cost-to-build/${cid}/`;
    const list = rows.map((x) => `${x.label.toLowerCase()} ${x.value}`).join(", ");
    const tagsQ = hashtagsFor({ id: "house" });
    const fb = (link) => `Is your builder's quote fair? Check it against listed prices in ${city}: ${list}. A line far above these deserves a question. Prices with sources, and the Quote Check waiting list: ${link}\n\n${tagsQ}`;
    return {
      template: "quote-check", route: `${cid}-country-quote-check`, from: city, to: r.name, amount: 0, currency: c.currency, receiveCurrency: c.currency,
      hook: `${rows[0].label} in ${city}: ${rows[0].value}. Is your builder charging more?`,
      ytHook: `Is your builder's quote fair? ${city} prices`,
      numbers: rows,
      checkedAt: buildCosts.updated + "T00:00:00Z", checkDate: buildCosts.updated,
      links: linksFor(url),
      captions: {
        instagram: `Is your builder's quote fair? Check it against listed prices in ${city}: ${list}. A line far above these deserves a question. Prices with sources: ${IG_LINK_TEXT}\n\n${tagsQ}`,
        facebook: fb(FB_LINK_TEXT),
        tiktok: `Check your builder's quote: ${list} (${city}). ${url}?ref=tt\n\n${tagsQ}`,
        youtube: fb(`${url}?ref=yt`)
      },
      hashtags: tagsQ
    };
  }
  return null;
}
// Mobile money: the services that pay the most into a wallet, for the next country due in the rotation
// that has at least three mobile-money quotes.
function walletReel() {
  // Only countries still due this cycle, so the no-repeat rotation holds.
  const { order, done } = rotationState();
  for (const cid of order.filter((c) => !done.includes(c))) {
    const r = corridors.receivers.find((x) => x.id === cid);
    const wallets = r ? walletsOf(r) : [];
    if (!wallets.length) continue;
    const prefs = [...new Set([...(REEL_SENDERS[cid] || []), ...corridors.senders.map((x) => x.id)])];
    for (const sid of prefs) {
      const route = `${sid}-${cid}`;
      const p = routeParts(route);
      if (!p) continue;
      const amount = config.defaultAmounts[p.s.currency] || 250;
      const d = rowsFor(route, amount, "mobile");
      if (!d || d.rows.length < 2) continue;
      const [a, b, c] = d.rows;
      const low = d.rows[d.rows.length - 1];
      const wName = wallets.slice(0, 2).join(" or ");
      const url = `${site}/send-money-to/${cid}/${wallets[0].toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/`;
      const tagsW = hashtagsFor(p.r);
      const fb = (link) => `Sending ${sendMoney(amount, p.s.currency)} to ${wName} in ${p.r.name}? ${a.p.name} pays the most into the wallet today: ${money(a.gets, p.r.currency)}, then ${b.p.name} ${money(b.gets, p.r.currency)}. Compare yours: ${link}\n\n${tagsW}`;
      return {
        template: "wallet", route, from: p.s.short, to: p.r.name, amount, currency: p.s.currency, receiveCurrency: p.r.currency,
        hook: `Sending ${sendMoney(amount, p.s.currency)} to ${wName}?`,
        ytHook: `Sending ${sendMoney(amount, p.s.currency)} to ${wallets[0]} in ${p.r.name}`,
        numbers: [
          { label: `Best: ${a.p.name}`, value: money(a.gets, p.r.currency), final: a.gets },
          { label: `Second: ${b.p.name}`, value: money(b.gets, p.r.currency), final: b.gets },
          ...(c ? [{ label: `Third: ${c.p.name}`, value: money(c.gets, p.r.currency), final: c.gets }] : []),
          { label: `Extra with ${a.p.name}`, value: money(a.gets - low.gets, p.r.currency), final: a.gets - low.gets }
        ],
        checkedAt: quotes.updatedAt || new Date().toISOString(), checkDate: (quotes.updatedAt || "").slice(0, 10),
        links: linksFor(url),
        captions: {
          instagram: `Sending ${sendMoney(amount, p.s.currency)} to ${wName} in ${p.r.name}? ${a.p.name} pays the most into the wallet today: ${money(a.gets, p.r.currency)}. Compare yours: ${IG_LINK_TEXT}\n\n${tagsW}`,
          facebook: fb(FB_LINK_TEXT),
          tiktok: `${wallets[0]}: ${a.p.name} pays ${money(a.gets, p.r.currency)} for ${sendMoney(amount, p.s.currency)} today. ${url}?ref=tt\n\n${tagsW}`,
          youtube: fb(`${url}?ref=yt`)
        },
        hashtags: tagsW
      };
    }
  }
  return null;
}

// Weekly calendar (owner's plan, 21 Nov 2026): each day of the week has a service. The options for a
// day are tried in order (weights from the weekly report can reorder options of the same service);
// the first that has live data wins, and "route" is the last resort.
export const WEEK_PLAN = { mon: ["best-vs-average", "route", "wallet", "house"], tue: ["house", "material", "quote-check", "route"], wed: ["rate-move", "route", "wallet", "best-vs-average", "house"], thu: ["material", "house", "quote-check", "route"], fri: ["wallet", "school-fees", "best-vs-average", "route", "house"], sat: ["house", "quote-check", "material", "route"], sun: ["best-vs-average", "route", "quote-check", "house"] }; // even mix, 9 Dec 2026 (same as schedule.week)
// Even mix (owner, 9 Dec 2026): transfer and building days alternate (schedule.week). The weekly
// report's weights (data/social/weights.json) then shift the balance: a day hands the lead to the
// other family when that family's average weight is at least schedule.familySwitchRatio (2) times
// its own (on swing days, schedule.flexDays, whichever is higher), and within a family the templates follow their weights.
const BUILD_FAMILY = new Set(["house", "material", "quote-check"]);
const familyOf = (t) => (BUILD_FAMILY.has(t) ? "building" : "transfer");
function dayOptions(date) {
  const plan = schedule.week || WEEK_PLAN;
  const opts = [...(plan[weekdayKey(date)] || ["route"])];
  const tw = (weights && weights.templates) || {};
  const w = (t) => tw[t] || 1;
  const avg = (fam) => { const ts = opts.filter((t) => familyOf(t) === fam); return ts.length ? ts.reduce((a, t) => a + w(t), 0) / ts.length : 0; };
  const leadFam = familyOf(opts.find((t) => t !== "rate-move") || "route");
  const other = leadFam === "building" ? "transfer" : "building";
  // Swing days (schedule.flexDays, Sunday) go to whichever family is doing better; other days
  // switch only when the other family does at least familySwitchRatio (2) times as well.
  const ratio = (schedule.flexDays || []).includes(weekdayKey(date)) ? 1.0001 : (schedule.familySwitchRatio || 2);
  const first = avg(other) >= ratio * avg(leadFam) && avg(other) > 0 ? other : leadFam;
  // rate-move stays first on a transfer-led day when it applies (a real move).
  const head = first === "transfer" && opts[0] === "rate-move" ? [opts.shift()] : [];
  const byW = (fam) => opts.filter((t) => familyOf(t) === fam && !head.includes(t)).sort((a, b) => w(b) - w(a));
  return [...head, ...byW(first), ...byW(first === "building" ? "transfer" : "building"), "route"].filter((x, i, a) => a.indexOf(x) === i);
}

function buildImage(reel) {
  if (!reel) return null;
  const rows = reel.numbers.slice(0, 4).map((n) => ({ label: n.label, value: n.value }));
  return {
    headline: reel.hook,
    rows,
    footnote: `Source: SendFair (sendfair.africa) · checked ${new Date(reel.checkDate + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`,
    cta: "sendfair.africa",
    link: reel.links ? reel.links.facebook.replace(/\?ref=fb$/, "") : routePage(reel.route)
  };
}

// A named series per template, so people recognise the format and come back for it. The name opens
// every caption and labels the Reel's first frame (and the carousel cover).
export const SERIES = {
  route: { name: "Rate of the day", emoji: "📊" },
  "best-vs-average": { name: "Best vs average", emoji: "⚖️" },
  house: { name: "What it costs to build", emoji: "🏠" },
  material: { name: "Build back home", emoji: "🧱" },
  tip: { name: "Sender's tip", emoji: "💡" },
  "rate-move": { name: "Rate alert", emoji: "📈" },
  wallet: { name: "Mobile money check", emoji: "📱" },
  "school-fees": { name: "School fees", emoji: "🎒" },
  "quote-check": { name: "Is your quote fair?", emoji: "🧾" }
};
// Building content (house costs, material prices) has its own wording on the Reel's last frame and
// the carousel's save line.
export const BUILDING = new Set(["house", "material", "quote-check"]);
let QUESTIONS = {};
try { QUESTIONS = read("data/social/questions.json"); } catch {}
// One comment prompt per caption, rotating by date (the day of the year, so it moves through the whole
// list: each time a template comes round it moves on). The first comment uses the next one, so it
// never repeats the caption.
function questionsFor(template, reel, visit) {
  const list = (QUESTIONS[template] || QUESTIONS.route || []).filter(Boolean);
  if (!list.length) return { caption: "", comment: "" };
  const fill = (q) => q.replace(/\{to\}/g, reel.to || "home").replace(/\{from\}/g, reel.from || "").replace(/\{city\}/g, reel.from || reel.to || "").replace(/\{material\}/g, reel.material || "cement");
  // Two prompts per visit (caption and first comment), so each visit moves on by two.
  const i = (visit * 2) % list.length;
  return { caption: fill(list[i]), comment: fill(list[(i + 1) % list.length]) };
}
const TIKTOK_MAX = 2200; // TikTok caption limit (characters)
const YT_TITLE_MAX = 95; // YouTube allows 100
const YT_FLAGS = { kenya: "🇰🇪", nigeria: "🇳🇬", ghana: "🇬🇭", southafrica: "🇿🇦", senegal: "🇸🇳", uganda: "🇺🇬", zimbabwe: "🇿🇼", morocco: "🇲🇦", ethiopia: "🇪🇹", cameroon: "🇨🇲", tanzania: "🇹🇿", ivorycoast: "🇨🇮", zambia: "🇿🇲", egypt: "🇪🇬", rwanda: "🇷🇼", mali: "🇲🇱", drc: "🇨🇩" };
const ytSlug = (name) => String(name || "").toLowerCase().replace(/[^a-z]/g, "").replace(/^the/, "");
const ytCid = (reel) => { const c = countryOfRoute(reel.route); return YT_FLAGS[c] ? c : (Object.keys(YT_FLAGS).find((k) => k === ytSlug(reel.to)) || ""); };
// Titles lead with what people type into search ("send money from the UK to Uganda", "cost to build a
// house in Senegal"), then the hook, then the country flag. Our series name stays in the description.
export function ytTitle(template, reel) {
  const clean = (x) => String(x || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  const flag = template === "material" ? "" : YT_FLAGS[ytCid(reel)] || "";
  const hook = clean(reel.ytHook || reel.hook);
  const lane = reel.from && reel.to && reel.from !== reel.to ? `from ${reel.from} to ${reel.to}` : `to ${reel.to || "Africa"}`;
  let head;
  switch (template) {
    case "route": head = `Send money ${lane}: who gives the most today?`; break;
    case "best-vs-average": head = `Send money ${lane}: best rate vs average`; break;
    case "tip": head = `Send money ${lane}: ${clean(hook.replace(/\s*\([^)]*\)\s*$/, ""))}`; break;
    case "rate-move": head = `${clean(String(reel.from).replace(/^the /, ""))} to ${reel.to} exchange rate: ${clean(reel.hook).replace(/^The rate /, "")}`; break;
    case "wallet": head = `Send money ${lane}: ${hook}`; break;
    case "house": head = `Cost to build ${/3-bedroom/.test(hook) ? "a 3-bedroom house" : "a house"} in ${hook.replace(/^.* in /, "") || reel.to}`; break;
    case "material": head = `${hook.replace(/:.*/, "")} prices in Africa: ${hook.replace(/^[^:]*:\s*/, "")}`; break;
    case "school-fees": head = `Paying school fees in ${reel.to} from abroad: ${hook.replace(/^.*?:\s*/, "")}`; break;
    case "quote-check": head = `Building in ${reel.from}${reel.to && reel.to !== reel.from ? ", " + reel.to : ""}: is your builder's quote fair?`; break;
    default: head = hook;
  }
  const tail = (flag ? " " + flag : "") + " #Shorts";
  const room = YT_TITLE_MAX - tail.length;
  head = clean(head);
  if (head.length > room) { head = head.slice(0, room - 1); head = head.slice(0, head.lastIndexOf(" ")).replace(/[\s,.:;—-]+$/, "") + "…"; }
  return head + tail;
}
// Three focused hashtags (YouTube shows the first three above the title), search tags, and the
// playlists each Short joins (one per series, one per country).
export function ytExtras(template, reel, series) {
  const multi = template === "material"; // one material across several countries
  const cid = multi ? "" : ytCid(reel);
  const country = multi ? "Africa" : reel.to && reel.to !== "Africa" ? reel.to : "";
  const tagName = ytSlug(country) || "africa";
  const building = BUILDING.has(template);
  const hashtags = building ? ["#buildinginafrica", `#${tagName}diaspora`, "#diaspora"] : ["#sendmoney", `#${tagName}diaspora`, "#remittance"];
  const from = reel.from && reel.from !== reel.to ? String(reel.from).replace(/^the /, "") : "";
  const tags = (building
    ? [`cost to build a house in ${country}`, `building in ${country}`, `${country} construction prices`, "diaspora building", "build back home", `${country} diaspora`, "SendFair"]
    : [`send money to ${country}`, ...(from ? [`send money from ${from} to ${country}`, `${from} to ${country} exchange rate`] : [`${country} exchange rate`]), "cheapest way to send money", "money transfer", "remittance", `${country} diaspora`, "Wise vs Remitly", "SendFair"]
  ).filter((t) => !/\bto\s*$|from\s+to|^\s/.test(t) && t.trim()).slice(0, 15);
  const playlists = [];
  if (series && series.name) playlists.push(series.name);
  if (cid && country) playlists.push(building ? `Building in ${country}` : `Sending money to ${country}`);
  return { hashtags, tags, playlists, cid };
}
// French for French-speaking countries (owner's choice, 23 Nov 2026): captions open with a French
// version (same figures, French labels, link to the French page where there is one), then the English;
// YouTube gets a French title and description as a localization.
const FR_COUNTRIES = { senegal: "au Sénégal", ivorycoast: "en Côte d'Ivoire", cameroon: "au Cameroun", mali: "au Mali", drc: "en RD Congo", morocco: "au Maroc", rwanda: "au Rwanda" };
const FR_BUILD_PAGES = new Set(["senegal", "ivorycoast", "cameroon", "mali", "drc", "rwanda"]);
const FR_LABELS = [[/^Best: /, "Meilleur : "], [/^Second: /, "Deuxième : "], [/^Third: /, "Troisième : "], [/^Lowest: /, "Le plus bas : "], [/^Extra with /, "En plus avec "], [/^Extra vs average$/, "En plus par rapport à la moyenne"], [/^Average cost$/, "Coût moyen"], [/^Economy$/, "Économique"], [/^Standard$/, "Standard"], [/^Luxury$/, "Haut de gamme"]];
const frLabel = (l) => { for (const [re, to] of FR_LABELS) if (re.test(l)) return l.replace(re, to); return l; };
export function frenchFor(template, reel) {
  const cid = countryOfRoute(reel.route);
  const au = cid && FR_COUNTRIES[cid];
  if (!au) return null;
  const send = reel.amount && reel.currency ? sendMoney(reel.amount, reel.currency) : "";
  const building = BUILDING.has(template);
  const hook = {
    route: `Vous envoyez ${send} ${au} ? Voici qui donne le plus aujourd'hui.`,
    "best-vs-average": `Combien coûte vraiment un envoi de ${send} ${au} ?`,
    tip: `Astuce d'envoi ${au} : comparez le montant que votre famille reçoit, pas seulement les frais. Un service « sans frais » peut coûter plus cher, car la marge est cachée dans le taux.`,
    "rate-move": `Alerte taux ${au} : le taux a bougé cette semaine (${String(reel.hook).replace(/^.*?([+-]?\d+(\.\d+)?%).*$/, "$1")}).`,
    wallet: `Envoyer de l'argent sur un compte mobile ${au} : qui donne le plus ?`,
    house: `Combien coûte la construction d'une maison de 3 chambres ${au} ?`,
    "quote-check": `Le devis de votre constructeur est-il juste ? Prix de référence ${au}.`
  }[template];
  if (!hook) return null;
  const lines = template === "tip" ? [] : (reel.numbers || []).map((n) => `${frLabel(n.label)} → ${n.value}`);
  const [sid, rid] = String(reel.route).split("-");
  const page = building
    ? (FR_BUILD_PAGES.has(cid) ? `${site}/fr/cost-to-build/${cid}/` : `${site}/cost-to-build/${cid}/`)
    : `${site}/fr/send-money/${sid}-to-${rid}/`;
  const link = (ref) => `${page}?ref=${ref}`;
  const body = (cta) => [hook, ...lines].join("\n") + `\n${cta}`;
  const titleCore = building
    ? (template === "house" ? `Coût de construction d'une maison ${au}` : `Devis de construction ${au} : est-il juste ?`)
    : `Envoyer de l'argent ${au} : qui donne le plus ?`;
  return {
    instagram: body(building ? "Tous les détails : lien en bio 🔗" : "Comparez votre montant : lien en bio 🔗"),
    facebook: body(`${building ? "Calculez le coût de votre maison" : "Comparez votre montant"} 👉 ${link("fb")}`),
    tiktok: body(`👉 ${link("tt")}`),
    youtube: { title: `${titleCore} ${YT_FLAGS[cid] || ""} #Shorts`.replace(/\s+/g, " ").slice(0, 100), description: body(`${building ? "Calculez le coût de votre maison" : "Comparez votre montant"} : ${link("yt")}\n🔔 Abonnez-vous : taux et coûts de construction chaque jour.`).slice(0, 4900) }
  };
}

export function buildPlan(now = new Date(), forceTemplate = null) {
  const date = postDate(now);
  const index = dayIndex(date);
  PLAN_DATE = date;
  const templates = schedule.templates || ["route"];
  let template = forceTemplate, reel = null;
  if (forceTemplate) reel = buildReel(forceTemplate, date, index);
  else if (schedule.week !== false) {
    for (const t of dayOptions(date)) { reel = buildReel(t, date, index); if (reel) { template = t; break; } }
  } else {
    template = pickTemplate(date, templates, weights);
    if (template === "rate-move" && !buildReel("rate-move", date, index)) template = "route";
    reel = buildReel(template, date, index);
  }
  if (!reel) return null;
  const wd = weekdayKey(date);
  const imageDay = (schedule.imagePostDays || []).includes(wd);
  const worthImage = imageDay && ["house", "material", "rate-move", "best-vs-average", "tip"].includes(template);
  const image = worthImage ? buildImage(reel) : null;
  const series = SERIES[template] || { name: "", emoji: "" };
  const q = questionsFor(template, reel, Math.floor(index / Math.max(1, templates.length)));
  reel.series = series;
  reel.question = q.caption;
  // Caption layout: "<emoji> <series> | <text>", a comment prompt, the share and follow ask
  // (Facebook's suggestions), then the hashtags.
  const follow = "Follow us everywhere: sendfair.africa/follow";
  // Facebook (22 Dec 2026, owner chose the reach fix): no share/follow ask on Facebook when
  // schedule.fbShareFollowLines is false, since Facebook shows posts that ask for shares to fewer people.
  const ask = { instagram: `Share this with someone who sends money home 🔁\n${follow}`, facebook: schedule.fbShareFollowLines === false ? "" : `Share this with someone who sends money home 🔁\n${follow}`, tiktok: `Share with someone who sends money home 🔁\n${follow}`, youtube: `Share this with someone who sends money home 🔁\nFollow us everywhere: ${site}/follow/?ref=yt` };
  const split = (c) => { const at = c.lastIndexOf("\n\n#"); return at >= 0 ? { body: c.slice(0, at), tags: c.slice(at + 2) } : { body: c, tags: "" }; };
  const parts = { ...reel.captions }; // the plain text per platform, before the layout below
  const compose = (k, extra = []) => {
    const { body, tags: ht } = split(parts[k] || "");
    // Facebook shows ~2 caption lines over the Reel before "…more" (owner, 9 Dec 2026: the caption
    // hid the video), so its caption opens with the short headline and the details follow.
    const head = k === "facebook" && reel.hook ? `${series.emoji || "👉"} ${reel.hook}\n\n${body}` : series.name ? `${series.emoji} ${series.name} | ${body}` : body;
    return [head, ...extra, q.caption, ask[k], ht].filter(Boolean).join("\n\n");
  };
  const captions = {};
  for (const k of ["instagram", "facebook", "tiktok"]) captions[k] = compose(k);
  if (captions.tiktok.length > TIKTOK_MAX) captions.tiktok = captions.tiktok.slice(0, TIKTOK_MAX);
  const yx = ytExtras(template, reel, series);
  const ytDesc = [split(compose("youtube")).body, "🔔 Subscribe for a daily rate and build-cost check.", yx.hashtags.join(" ")].join("\n\n");
  captions.youtube = { title: ytTitle(template, reel), description: ytDesc.slice(0, 5000).replace(/[<>]/g, ""), tags: yx.tags, playlists: yx.playlists, comment: `${q.comment || "Where do you send money to? 👇"}\n\nCompare any amount 👉 ${site}/?ref=yt`.trim(), language: "en" };
  const fr = frenchFor(template, reel);
  if (fr) {
    for (const k of ["instagram", "facebook", "tiktok"]) captions[k] = `🇫🇷 ${fr[k]}\n\n🇬🇧 ${captions[k]}`;
    if (captions.tiktok.length > TIKTOK_MAX) captions.tiktok = captions.tiktok.slice(0, TIKTOK_MAX);
    captions.youtube.localizations = { fr: { title: fr.youtube.title.replace(/[<>]/g, ""), description: fr.youtube.description.replace(/[<>]/g, "") } };
    reel.lang = "fr";
  }
  reel.captions = captions;
  // First comments, posted by social-publish.mjs right after each post: the link and a question on
  // both platforms (owner's rule, 12 Dec 2026: every comment carries the link; Instagram shows it as text).
  const lead = template === "house" ? "See every line of the receipt 👉" : template === "material" || template === "quote-check" ? "Every price with its source 👉" : template === "school-fees" ? "Every amount, from every country 👉" : "Compare your own amount 👉";
  reel.comments = { facebook: `${lead} ${reel.links.facebook}\n\n${q.comment}`.trim(), instagram: `${lead} ${reel.links.instagram}\n\n${q.comment}`.trim() };
  // FORCE_REEL=1 (manual test runs only): build the Reel even on a carousel day.
  const carousel = (schedule.carouselDays || []).includes(wd) && process.env.FORCE_REEL !== "1" ? buildCarousel(reel, (k) => compose(k, [`Swipe for the full numbers 👉 Save this for your ${BUILDING.has(template) ? "build" : "next transfer"} 📌`])) : null;
  return { date, weekday: wd, template, route: reel.route, reel, image, carousel, generatedAt: now.toISOString(), schedule };
}

// Carousel script: slide 1 the hook over the day's photo, then one figure per slide (the same ranked
// numbers as the Reel), then what the numbers mean in one plain sentence, then save/share over the
// second photo. 5–7 slides. Every figure in the insight comes from reel.numbers.
const nameOf = (label) => String(label || "").replace(/^[^:]*:\s*/, "");
function insightFor(reel) {
  const n = reel.numbers;
  const byLabel = (re) => n.find((x) => re.test(x.label));
  if (reel.template === "route") {
    const best = byLabel(/^Best:/), low = byLabel(/^Lowest:/), extra = byLabel(/^Extra with/);
    if (best && low && extra) return `On the same ${sendMoney(reel.amount, reel.currency)}, ${nameOf(best.label)} pays ${extra.value} more than ${nameOf(low.label)}. Same money sent, more at home.`;
  }
  if (reel.template === "best-vs-average") {
    const avg = n[0], best = n[1], extra = n[2];
    if (avg && best && extra) return `An average service keeps ${avg.value} of what you send. ${nameOf(best.label)} pays ${extra.value} more than the average today.`;
  }
  if (reel.template === "house") {
    const [eco, std, lux] = n;
    if (eco && std && lux) return `Standard finish adds ${money(std.final - eco.final, reel.receiveCurrency)} over economy. Luxury adds ${money(lux.final - std.final, reel.receiveCurrency)} more. Every line is on the receipt.`;
  }
  if (reel.template === "material") {
    const cheap = n[0], dear = n[n.length - 1];
    const where = (x) => x.label.split(" · ")[0];
    if (cheap && dear && cheap.usd && dear.usd && usdStr(cheap.usd) !== usdStr(dear.usd)) return `About ${usdStr(cheap.usd)} in ${where(cheap)}, about ${usdStr(dear.usd)} in ${where(dear)}. Price your whole house before you send the money.`;
  }
  if (reel.template === "tip") {
    const gap = n[n.length - 1];
    if (gap) return `On ${reel.from} to ${reel.to} today, the gap between the best and the lowest service is ${gap.value}. Check before you send.`;
  }
  const best = byLabel(/^Best:/);
  return best ? `${nameOf(best.label)} pays the most today: ${best.value}. Rates move, so check before every transfer.` : "Rates move every day. Check before every transfer.";
}
// captionFor(platform) lays out the carousel caption the same way as the Reel's, with the swipe and
// save line straight after the text.
function buildCarousel(reel, captionFor) {
  if (!reel || !reel.numbers || !reel.numbers.length) return null;
  const captions = {};
  for (const k of ["instagram", "facebook"]) captions[k] = captionFor(k);
  return { insight: insightFor(reel), captions };
}

const isCli = process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("social-content.mjs");
if (isCli) {
  const plan = buildPlan();
  fs.mkdirSync("data/social", { recursive: true });
  if (!plan) { console.error("No plan: not enough live data today."); process.exit(1); }
  fs.writeFileSync("data/social/plan.json", JSON.stringify(plan, null, 1) + "\n");
  console.log(`Plan ${plan.date}: ${plan.template} on ${plan.route}${plan.image ? " (+ image post)" : ""}`);
}
