// Scrapes WorldRemit's public web quote for each SendFair route using a headless browser
// (WorldRemit renders its rate with JavaScript, so a plain fetch returns no rate).
// Writes data/worldremit-quotes.json (merged into the comparison by the build).
// Run hourly by .github/workflows/update-midmarket.yml ("Update rates"), which commits all data sources at once.
// A failed read keeps the last successful quote for that route. A quote read in the last hour
// is not scraped again, so the :47 backup run only retries routes that are missing or due.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keepPreviousQuotes } from "./fetch-remitly-sendwave.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const readOpt = (f, d) => { try { return read(f); } catch { return d; } };

// SendFair sender id -> WorldRemit send country code (ISO) + currency. "europe" uses Germany
// as the eurozone proxy because WorldRemit asks for a specific send country.
export const SEND = {
  uk: { cc: "gb", cur: "GBP" },
  us: { cc: "us", cur: "USD" },
  canada: { cc: "ca", cur: "CAD" },
  australia: { cc: "au", cur: "AUD" },
  europe: { cc: "de", cur: "EUR" },
};
export const RECV = {
  nigeria: { cc: "ng", cur: "NGN" }, ghana: { cc: "gh", cur: "GHS" }, kenya: { cc: "ke", cur: "KES" },
  uganda: { cc: "ug", cur: "UGX" }, zambia: { cc: "zm", cur: "ZMW" }, zimbabwe: { cc: "zw", cur: "USD" },
  egypt: { cc: "eg", cur: "EGP" }, morocco: { cc: "ma", cur: "MAD" }, senegal: { cc: "sn", cur: "XOF" },
  ivorycoast: { cc: "ci", cur: "XOF" }, mali: { cc: "ml", cur: "XOF" }, cameroon: { cc: "cm", cur: "XAF" },
  ethiopia: { cc: "et", cur: "ETB" }, southafrica: { cc: "za", cur: "ZAR" }, tanzania: { cc: "tz", cur: "TZS" },
  drc: { cc: "cd", cur: "USD" }, rwanda: { cc: "rw", cur: "RWF" },
};

export function worldremitJobs(corridors, defaultAmounts) {
  const jobs = [];
  for (const s of corridors.senders) for (const r of corridors.receivers) {
    if (SEND[s.id] && RECV[r.id]) jobs.push({ route: `${s.id}-${r.id}`, from: SEND[s.id], to: RECV[r.id], amount: (defaultAmounts && defaultAmounts[SEND[s.id].cur]) || 250 });
  }
  return jobs;
}

// WorldRemit is read on the hourly job. A quote younger than this is fresh enough to skip,
// so a second run in the same hour only retries routes that failed or were never read.
export const READ_EVERY_H = 1;

export function staleWorldremitJobs(jobs, prevQuotes, now = new Date(), maxH = READ_EVERY_H) {
  return (jobs || []).filter((job) => {
    const q = ((prevQuotes || {})[job.route] || [])[0];
    const t = Date.parse((q && q.checkedAt) || "");
    return !Number.isFinite(t) || (now.getTime() - t) / 3600000 >= maxH;
  });
}

export function parseRate(text, fromCur, toCur) {
  const m = text.match(new RegExp("1\\s*" + fromCur + "\\s*=\\s*([\\d,.]+)\\s*" + toCur, "i"))
    || text.match(/1\s*[A-Z]{3}\s*=\s*([\d,.]+)\s*[A-Z]{3}/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : null;
}
export function parseFee(text) {
  // WorldRemit renders the fee as a line: "Fee" then, on the next line, "0 USD" / "1.99 GBP".
  const m = text.match(/Fee\s*\n+\s*([\d,.]+)\s*[A-Z]{3}/);
  return m ? parseFloat(m[1].replace(/,/g, "")) : 0;
}

async function scrape(browser, job) {
  const url = `https://www.worldremit.com/en?selectfrom=${job.from.cc}&selectto=${job.to.cc}&amountfrom=${job.amount}&currencyfrom=${job.from.cur.toLowerCase()}&currencyto=${job.to.cur.toLowerCase()}`;
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    // The calculator renders its rate with JavaScript, sometimes well after load. A fixed 6 s wait
    // read only 2-3 of 85 routes from 24 Nov 2026; wait for the rate itself (up to 25 s) instead.
    await page.waitForFunction(() => /1\s*[A-Z]{3}\s*=\s*[\d,.]+\s*[A-Z]{3}/.test(document.body ? document.body.innerText : ""), null, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => (document.body ? document.body.innerText : ""));
    const rate = parseRate(text, job.from.cur, job.to.cur);
    const promo = /First Transfer Rate/i.test(text);
    if (!rate || rate <= 0 || promo) return { quote: null, text, why: promo ? "first-transfer promo shown" : "no rate on page: " + (await page.title()).slice(0, 60) + " | " + text.replace(/\s+/g, " ").slice(0, 100) };
    const fee = parseFee(text);
    const quote = { provider: "worldremit", rate, feeFixed: fee, feePct: 0, payout: [], speed: "", note: "Updated automatically from WorldRemit; confirm on the provider's site", refAmount: job.amount, checkedAt: new Date().toISOString(), source: "worldremit" };
    return { quote, text };
  } catch (e) {
    return { quote: null, text: "", why: "error: " + String(e && e.message).split("\n")[0].slice(0, 120) };
  } finally {
    await page.close();
  }
}

async function pool(jobs, limit, fn) {
  const results = new Array(jobs.length);
  let i = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (i < jobs.length) { const idx = i++; results[idx] = await fn(jobs[idx]); }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const corridors = read("data/corridors.json");
  const config = read("config.json");
  const prevFile = readOpt("data/worldremit-quotes.json", { quotes: {} });
  const allJobs = worldremitJobs(corridors, config.defaultAmounts);
  const jobs = process.env.WR_FORCE === "1" ? allJobs : staleWorldremitJobs(allJobs, prevFile.quotes);
  if (!jobs.length) {
    console.log(`WorldRemit: every saved scrape is under ${READ_EVERY_H} h old; nothing to do.`);
    return;
  }

  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  // Warm up once so WorldRemit's "First Transfer Rate" first-visit promo is consumed and the
  // routes below are scraped at the standard rate, not the promotional one.
  {
    const warm = await browser.newPage();
    try { await warm.goto("https://www.worldremit.com/en", { waitUntil: "domcontentloaded", timeout: 45000 }); await warm.waitForTimeout(4000); } catch {}
    await warm.close();
  }

  const out = { updatedAt: new Date().toISOString(), quotes: {} };
  let ok = 0, failed = 0;
  const reasons = {};
  try {
    const results = await pool(jobs, 6, (job) => scrape(browser, job));
    for (let i = 0; i < jobs.length; i++) {
      if (results[i] && results[i].quote) { out.quotes[jobs[i].route] = [results[i].quote]; ok++; }
      else { failed++; const w = (results[i] && results[i].why) || "unknown"; const k = w.split(":")[0]; reasons[k] = reasons[k] || { n: 0, example: `${jobs[i].route}: ${w}` }; reasons[k].n++; }
    }
  } finally {
    await browser.close();
  }

  if (!ok) {
    console.error("WorldRemit: no quotes scraped. Leaving data/worldremit-quotes.json unchanged.");
    process.exitCode = 1;
  } else {
    const saved = { updatedAt: out.updatedAt, quotes: keepPreviousQuotes(prevFile.quotes, out.quotes) };
    fs.writeFileSync(path.join(ROOT, "data/worldremit-quotes.json"), JSON.stringify(saved, null, 1) + "\n");
    console.log(`WorldRemit: ${ok} quotes scraped, ${failed} failed. Kept the last successful quote for any route this run did not refresh.`);
  }
  // Why routes failed, one line per reason with an example, so a broken scrape is diagnosable from the log.
  for (const [k, v] of Object.entries(reasons)) console.log(`WorldRemit failed (${v.n}x) ${k} e.g. ${v.example}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
