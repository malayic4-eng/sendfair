// SendFair Building Materials Price Index (first issue December 2026, owner asked for "a monthly
// African construction materials price index").
// An issue is a dated copy of six core prices from data/build-costs.json, the same prices the house
// calculator uses. Only a country's own price counts: a line borrowed or scaled from another country
// is left out. Each line keeps the day it was last checked, so a price that was not rechecked since
// the last issue shows no change rather than a false 0%.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const BC = require("../src/build-cost.js");

export const MATERIALS = [
  { key: "cement", name: "Cement", unit: "50 kg bag", qty: "cementBags" },
  { key: "steel", name: "Steel bar", unit: "kg", qty: "steelKg" },
  { key: "blocks", name: "Building block", unit: "block", qty: "blocks" },
  { key: "sand", name: "Sand", unit: "m³", qty: "sandM3" },
  { key: "ballast", name: "Ballast / gravel", unit: "m³", qty: "ballastM3" },
  { key: "roof", name: "Roofing sheet", unit: "m² of cover", qty: "roofM2" }
];
export const BASKET_M2 = 110;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (m) => { const [y, mo] = String(m).split("-").map(Number); return `${MONTHS[mo - 1]} ${y}`; };
export const prevMonth = (m) => { const [y, mo] = String(m).split("-").map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };
export const nextMonth = (m) => { const [y, mo] = String(m).split("-").map(Number); const d = new Date(Date.UTC(y, mo, 1)); return d.toISOString().slice(0, 7); };

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// One issue from the price list as it stands. `rates` are units per US dollar (midmarket.rates).
export function snapshotIssue({ buildCosts, rates, fxAt, month, published }) {
  const q = BC.quantities(buildCosts, BASKET_M2, 1, "sheet");
  const basket = Object.fromEntries(MATERIALS.map((m) => [m.key, round(q[m.qty], 2)]));
  const countries = {};
  for (const [id, c] of Object.entries(buildCosts.countries || {})) {
    const own = c.items || {};
    const lines = {};
    for (const m of MATERIALS) {
      const item = own[m.key];
      if (!item || !(item.price > 0 || (item.options && item.options.length))) continue;
      const p = BC.priceOf(buildCosts, id, m.key, rates);
      if (!p || !(p.price > 0)) continue;
      lines[m.key] = {
        price: round(p.price, 2),
        type: p.optionId && p.optionId !== "listed" ? p.optionName : "",
        guide: !p.quoted,
        checked: BC.checkedOf(buildCosts, id, m.key),
        source: p.source || "",
        url: p.url || ""
      };
    }
    if (!Object.keys(lines).length) continue;
    const usdRate = Number(rates[c.currency]);
    const complete = MATERIALS.every((m) => lines[m.key]);
    const basketLocal = complete ? round(MATERIALS.reduce((s, m) => s + lines[m.key].price * basket[m.key], 0), 0) : null;
    countries[id] = {
      name: c.name, city: c.city || "", currency: c.currency,
      usdRate: usdRate > 0 ? usdRate : null,
      lines, complete,
      guideLines: MATERIALS.filter((m) => lines[m.key] && lines[m.key].guide).map((m) => m.key),
      basketLocal,
      basketUsd: complete && usdRate > 0 ? round(basketLocal / usdRate, 0) : null
    };
  }
  return { month, label: monthLabel(month), published, fxAt: fxAt || "", basketM2: BASKET_M2, basket, barKg: buildCosts.barKg || 10.65, countries };
}

// Changes since the issue before. A line counts only if it was checked after the earlier issue's
// newest check date (otherwise it is "not rechecked"). The basket change is given only when all six
// lines were rechecked.
export function changes(issue, before) {
  const out = {};
  if (!before) return out;
  const since = Object.values(before.countries).flatMap((c) => Object.values(c.lines).map((l) => l.checked)).sort().pop() || "";
  for (const [id, c] of Object.entries(issue.countries)) {
    const b = before.countries[id];
    const lines = {};
    let all = true;
    for (const m of MATERIALS) {
      const now = c.lines[m.key], was = b && b.lines[m.key];
      if (!now || !was) { all = false; continue; }
      const fresh = now.checked > since || now.price !== was.price;
      if (!fresh) { lines[m.key] = { rechecked: false }; all = false; continue; }
      lines[m.key] = { rechecked: true, pct: was.price > 0 ? (now.price - was.price) / was.price : null };
    }
    const basketPct = all && c.basketLocal && b && b.basketLocal ? (c.basketLocal - b.basketLocal) / b.basketLocal : null;
    const basketUsdPct = c.basketUsd && b && b.basketUsd && basketPct != null ? (c.basketUsd - b.basketUsd) / b.basketUsd : null;
    out[id] = { lines, basketPct, basketUsdPct };
  }
  return out;
}

export function issueCsv(issue) {
  const head = ["country", "city", "currency", "material", "type", "unit", "price_local", "price_usd", "checked", "guide", "source_url"];
  const rows = [];
  for (const [id, c] of Object.entries(issue.countries)) {
    for (const m of MATERIALS) {
      const l = c.lines[m.key];
      if (!l) continue;
      rows.push([c.name, c.city, c.currency, m.name, l.type || "", m.unit, l.price, c.usdRate ? round(l.price / c.usdRate, 4) : "", l.checked, l.guide ? "yes" : "no", l.url]);
    }
  }
  const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
  return "Source: SendFair Building Materials Price Index (sendfair.africa) — CC BY 4.0\n" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
