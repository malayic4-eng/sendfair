// One place that merges the quotes read straight from providers' own sites into data/quotes.json's
// list, so the site build, the daily Reel, the carousels and the rate history all rank the same quotes.
import fs from "node:fs";
import path from "node:path";

const readOptional = (root, f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); } catch { return fallback; } };

// Mutates and returns quotesFile.
export function mergeScraped(quotesFile, root) {
  quotesFile.quotes = quotesFile.quotes || {};
  // WorldRemit and the extra providers: their file replaces that provider on every route it covers.
  for (const [file, providers] of [
    ["worldremit-quotes.json", new Set(["worldremit"])],
    ["extra-quotes.json", new Set(["ria", "mukuru", "transfergo", "paysend", "xe", "smallworld", "ace", "sigue", "ofx"])],
  ]) {
    const scraped = readOptional(root, `data/${file}`, { quotes: {} });
    for (const [k, list] of Object.entries(scraped.quotes || {})) {
      quotesFile.quotes[k] = [...(list || []), ...(quotesFile.quotes[k] || []).filter((q) => !providers.has(q.provider))];
    }
  }
  // Remitly/Sendwave (scripts/fetch-remitly-sendwave.mjs): replaced per route AND per provider, and only
  // the non-feed quote; a provider not read on a route keeps its earlier quote, Wise-feed quotes are
  // never touched, and a direct quote older than the quote it would replace is ignored.
  const direct = readOptional(root, "data/direct-quotes.json", { quotes: {} });
  const fromFeed = (q) => q.source === "wise-feed" || q.feed === true;
  for (const [k, list] of Object.entries(direct.quotes || {})) {
    const cur = quotesFile.quotes[k] || [];
    const fresh = (list || []).filter((d) => !cur.some((q) => q.provider === d.provider && !fromFeed(q) && (q.checkedAt || "") > (d.checkedAt || "")));
    const ids = new Set(fresh.map((q) => q.provider));
    if (!ids.size) continue;
    quotesFile.quotes[k] = [...fresh, ...cur.filter((q) => !(ids.has(q.provider) && !fromFeed(q)))];
    if (quotesFile.coverage && quotesFile.coverage[k]) for (const id of ids) if (!quotesFile.coverage[k].includes(id)) quotesFile.coverage[k].push(id);
  }
  return quotesFile;
}
