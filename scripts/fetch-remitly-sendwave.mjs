// Reads Remitly's and Sendwave's standard prices from their public calculators, so their quotes
// stop going stale when the daily hand check can't run (it needs the owner's computer online).
// Writes data/direct-quotes.json, which the build merges per route and per provider: a provider
// that could not be read on a route keeps its previous quote there.
// A failed read must also keep the last successful scrape in this file. Rewriting the file
// with only this run's successes dropped Remitly UK–Nigeria on 20 Dec 2026 after a NOT_ALLOWED
// reply, so the site fell back to a 17 Dec hand check and showed "Not rechecked today".
//
// Which routes: every route where data/quotes.json has a Remitly or Sendwave quote that does NOT
// come from the Wise feed (the feed already refreshes those hourly), plus EXTRA below.
// How: a headless browser opens the provider's public converter page, then asks the same price
// endpoint that page uses, at SendFair's reference amount. Standard rates only: Remitly's
// "promotional_exchange_rate" and Sendwave's "Intro Rate Discount" are ignored.
// Run hourly by .github/workflows/update-midmarket.yml; any failure leaves the old quote in place.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyOverrides } from "./feed-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const readOpt = (f, d) => { try { return read(f); } catch { return d; } };

export const SEND = {
  uk: { iso3: "GBR", iso2: "gb", cur: "GBP", swLocale: "en-gb", rmLocale: "gb/en" },
  us: { iso3: "USA", iso2: "us", cur: "USD", swLocale: "en-us", rmLocale: "us/en" },
  canada: { iso3: "CAN", iso2: "ca", cur: "CAD", swLocale: "en-ca", rmLocale: "ca/en" },
  australia: { iso3: "AUS", iso2: "au", cur: "AUD", swLocale: null, rmLocale: "au/en" },
};
export const RECV = {
  nigeria: ["NGA", "ng", "NGN"], ghana: ["GHA", "gh", "GHS"], kenya: ["KEN", "ke", "KES"], uganda: ["UGA", "ug", "UGX"],
  zambia: ["ZMB", "zm", "ZMW"], zimbabwe: ["ZWE", "zw", "USD"], egypt: ["EGY", "eg", "EGP"], morocco: ["MAR", "ma", "MAD"],
  senegal: ["SEN", "sn", "XOF"], ivorycoast: ["CIV", "ci", "XOF"], mali: ["MLI", "ml", "XOF"], cameroon: ["CMR", "cm", "XAF"],
  ethiopia: ["ETH", "et", "ETB"], southafrica: ["ZAF", "za", "ZAR"], tanzania: ["TZA", "tz", "TZS"], rwanda: ["RWA", "rw", "RWF"],
  drc: ["COD", "cd", "USD"],
};
// Routes worth reading even without an existing hand-checked quote (found offered on 23 Nov 2026).
// Plus the thin routes (no fresh quote, or only one service, on 24 Nov 2026): every sender for these
// receivers is tried; a provider that doesn't serve a corridor answers "unsupported" and is skipped.
const THIN = ["zimbabwe", "ivorycoast", "mali", "drc", "cameroon", "zambia", "senegal"];
const EXTRA = [["remitly", "us-zambia"], ...["remitly", "sendwave"].flatMap((p) => ["us", "uk", "canada", "australia"].flatMap((s) => THIN.map((r) => [p, `${s}-${r}`])))];

const isFeed = (q) => q.source === "wise-feed" || q.feed === true;
const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));

export function pickJobs(quotesFile, defaultAmounts) {
  const seen = new Set(), jobs = [];
  const add = (provider, route) => {
    const key = provider + "|" + route;
    const [sid, rid] = route.split("-");
    const s = SEND[sid], r = RECV[rid];
    if (seen.has(key) || !s || !r) return;
    if (provider === "sendwave" && !s.swLocale) return;
    seen.add(key);
    jobs.push({ provider, route, s, r: { iso3: r[0], iso2: r[1], cur: r[2] }, amount: (defaultAmounts && defaultAmounts[s.cur]) || 250 });
  };
  for (const [route, list] of Object.entries(quotesFile.quotes || {})) {
    for (const q of list || []) if ((q.provider === "remitly" || q.provider === "sendwave") && !isFeed(q)) add(q.provider, route);
  }
  for (const [p, r] of EXTRA) add(p, r);
  return jobs;
}

// Remitly calculator estimate -> { rate, fee } at the standard rate, or null.
export function parseRemitly(json) {
  const e = json && json.estimate;
  if (!e || !e.exchange_rate) return null;
  const rate = num(e.exchange_rate.base_rate);
  // total_fee_amount is already the full fee, before any first-transfer discount (Remitly charges
  // send + fee - discount), so the discount must not be added: that doubled the fee until 18 Dec 2026.
  const fee = num(e.fee && e.fee.total_fee_amount) || 0;
  if (!(rate > 0) || !(fee >= 0)) return null;
  return { rate, fee: Math.round(fee * 100) / 100, payIn: e.pay_in_method || "" };
}

// Sendwave public pricing -> { rate, fee } at the standard (base) rate, or null.
export function parseSendwave(json) {
  if (!json || json.code) return null;
  const rate = num(json.baseExchangeRate), fee = num(json.baseFeeAmount);
  if (!(rate > 0) || !(fee >= 0)) return null;
  return { rate, fee: Math.round(fee * 100) / 100 };
}

// Reject a rate more than 2% above or 12% below mid-market (same rule as the hand check).
export function sane(rate, mid) {
  if (!(mid > 0)) return true;
  return rate <= mid * 1.02 && rate >= mid * 0.88;
}

export function midFor(midmarket, s, r) {
  const rates = (midmarket && midmarket.rates) || {};
  return rates[r.cur] && rates[s.cur] ? rates[r.cur] / rates[s.cur] : NaN;
}

export function buildQuote(job, parsed, prev, now) {
  const name = job.provider === "remitly" ? "Remitly" : "Sendwave";
  const q = {
    provider: job.provider, rate: parsed.rate, feeFixed: parsed.fee, feePct: 0,
    payout: (prev && prev.payout && prev.payout.length) ? prev.payout : [],
    speed: (prev && prev.speed) || "",
    note: `Updated automatically from ${name}'s website (standard rate; new-customer offers not included); confirm on the provider's site`,
    refAmount: job.amount, checkedAt: now, source: "scrape",
  };
  // Always name the receiving country: XOF (Senegal, Côte d'Ivoire, Mali) and USD (Zimbabwe, DR Congo) are shared.
  q.country = (prev && prev.country) || String(job.r.iso2).toUpperCase();
  if (prev && prev.variant) q.variant = prev.variant;
  return q;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Twice a day is enough (quotes go stale after 36 h) and keeps the load on the providers' sites to
// about the level of the old hand check. The hourly workflow calls this every hour. It used to read
// only when the run STARTED at 06:xx or 18:xx UTC, but GitHub often starts scheduled runs late, so
// the run landed at 05:xx or 07:xx and nothing was read for days (27-29 Nov 2026). Now it reads
// whenever the last saved reading is at least READ_EVERY_H hours old, or RS_FORCE=1 (manual runs).
export const READ_EVERY_H = 11;
export function isDue(lastIso, now = new Date()) {
  const t = Date.parse(lastIso || "");
  return !Number.isFinite(t) || (now.getTime() - t) / 3600000 >= READ_EVERY_H;
}

// Jobs whose last saved scrape is missing or at least maxH hours old.
export function staleJobs(jobs, prevQuotes, now = new Date(), maxH = READ_EVERY_H) {
  const have = new Map();
  for (const [route, list] of Object.entries(prevQuotes || {})) {
    for (const q of list || []) have.set(`${q.provider}|${route}`, q.checkedAt);
  }
  return (jobs || []).filter((job) => {
    const t = Date.parse(have.get(`${job.provider}|${job.route}`) || "");
    return !Number.isFinite(t) || (now.getTime() - t) / 3600000 >= maxH;
  });
}

// Keep the previous scrape for any route/provider this run did not refresh.
export function keepPreviousQuotes(prevQuotes, freshQuotes) {
  const out = {};
  for (const [route, list] of Object.entries(prevQuotes || {})) out[route] = [...(list || [])];
  for (const [route, list] of Object.entries(freshQuotes || {})) {
    const ids = new Set((list || []).map((q) => q.provider));
    out[route] = [...(list || []), ...((out[route] || []).filter((q) => !ids.has(q.provider)))];
  }
  return out;
}

async function main() {
  const prevFile = readOpt("data/direct-quotes.json", { quotes: {} });
  const last = prevFile.updatedAt;
  const quotesFile = read("data/quotes.json");
  const config = read("config.json");
  const allJobs = pickJobs(quotesFile, config.defaultAmounts);
  const retry = staleJobs(allJobs, prevFile.quotes);
  const fullDue = process.env.RS_FORCE === "1" || isDue(last);
  if (!fullDue && !retry.length) {
    console.log(`Remitly/Sendwave: last reading ${last} is under ${READ_EVERY_H} h old; nothing to do.`);
    return;
  }
  const { chromium } = await import("playwright");
  // Same mid-market reference the site shows: the free feed corrected with Wise's own rates.
  const midmarket = readOpt("data/midmarket.json", {});
  try { applyOverrides(midmarket, read("data/mid-overrides.json")); } catch {}
  // A full read covers every job. Otherwise only retry routes whose last scrape is missing or old,
  // so a Remitly rate-limit on one corridor is tried again on the next hourly run.
  const jobs = fullDue ? allJobs : retry;
  if (!fullDue) console.log(`Remitly/Sendwave: retrying ${jobs.length} route(s) whose last scrape is missing or ${READ_EVERY_H}+ h old.`);
  const prevOf = (job) => ((quotesFile.quotes || {})[job.route] || []).find((q) => q.provider === job.provider && !isFeed(q));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: "en-GB" });
  const out = { updatedAt: new Date().toISOString(), quotes: {} };
  let ok = 0; const failed = [];
  try {
    const pages = {};
    const pageFor = async (provider) => {
      if (pages[provider]) return pages[provider];
      const page = await ctx.newPage();
      const url = provider === "remitly" ? "https://www.remitly.com/gb/en/currency-converter/gbp-to-ngn-rate" : "https://www.sendwave.com/en-gb";
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(4000);
      pages[provider] = page;
      return page;
    };
    const deadline = Date.now() + 18 * 60 * 1000; // stop in time to save what was read
    for (const job of jobs) {
      if (Date.now() > deadline) { failed.push(`${job.provider} ${job.route}: out of time this run`); continue; }
      let parsed = null, why = "";
      try {
        const page = await pageFor(job.provider);
        const url = job.provider === "remitly"
          ? `https://api.remitly.com/v3/calculator/estimate?conduit=${job.s.iso3}%3A${job.s.cur}-${job.r.iso3}%3A${job.r.cur}&anchor=SEND&amount=${job.amount}&purpose=OTHER&customer_segment=STANDARD&customer_recognition=UNRECOGNIZED&strict_promo=false`
          : `/api/pricing/public?amountType=SEND&receiveCurrency=${job.r.cur}&amount=${job.amount}&sendCurrency=${job.s.cur}&sendCountryIso2=${job.s.iso2}&receiveCountryIso2=${job.r.iso2}&locale=${job.s.swLocale}`;
        for (let attempt = 0; attempt < 4 && !parsed; attempt++) {
          if (attempt) await sleep(6000 * attempt);
          const json = await page.evaluate(async (u) => { try { const r = await fetch(u); return await r.json(); } catch (e) { return { error: String(e) }; } }, url);
          parsed = job.provider === "remitly" ? parseRemitly(json) : parseSendwave(json);
          if (!parsed) why = JSON.stringify(json).slice(0, 120);
          // Retry only when the provider is slowing us down or the request failed; any other answer
          // (e.g. Remitly's "unsupported corridor", or no price for a route) won't change on a retry.
          if (!parsed && !/NOT_ALLOWED|rate-limited|Too many|"error"/i.test(why)) break;
        }
        await sleep(2500);
      } catch (e) { why = e && e.message; }
      const mid = midFor(midmarket, job.s, job.r);
      if (parsed && !sane(parsed.rate, mid)) { why = `rate ${parsed.rate} outside 2%/12% of mid ${mid.toFixed(4)}`; parsed = null; }
      if (!parsed) { failed.push(`${job.provider} ${job.route}: ${why}`); continue; }
      (out.quotes[job.route] = out.quotes[job.route] || []).push(buildQuote(job, parsed, prevOf(job), new Date().toISOString()));
      ok++;
    }
  } finally {
    await browser.close();
  }
  for (const f of failed) console.log("skipped " + f);
  if (!ok) {
    console.error("Remitly/Sendwave: nothing read. Leaving data/direct-quotes.json unchanged.");
    process.exitCode = 1;
    return;
  }
  const saved = { updatedAt: out.updatedAt, quotes: keepPreviousQuotes(prevFile.quotes, out.quotes) };
  fs.writeFileSync(path.join(ROOT, "data/direct-quotes.json"), JSON.stringify(saved, null, 1) + "\n");
  console.log(`Remitly/Sendwave: ${ok} of ${jobs.length} quotes read, ${failed.length} skipped.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
