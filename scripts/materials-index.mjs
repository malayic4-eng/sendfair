// Adds one monthly issue of the Building Materials Price Index to data/materials-index.json.
//   node scripts/materials-index.mjs            -> the month that just ended (run on the 1st)
//   node scripts/materials-index.mjs 2026-12    -> that month
//   add --force to replace an issue that already exists.
// The prices are data/build-costs.json as it stands (refreshed by hand each month); the US dollar
// figures use data/midmarket.json with data/mid-overrides.json applied, as the site does.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snapshotIssue, prevMonth } from "./materials-index-lib.mjs";
import { applyOverrides } from "./feed-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const args = process.argv.slice(2);
const force = args.includes("--force");
const today = new Date().toISOString().slice(0, 10);
const month = args.find((a) => /^\d{4}-\d{2}$/.test(a)) || prevMonth(today.slice(0, 7));

const file = path.join(ROOT, "data/materials-index.json");
const store = fs.existsSync(file) ? read("data/materials-index.json") : { note: "", issues: [] };
store.note = "SendFair Building Materials Price Index. One issue a month: six core prices per country from data/build-costs.json (own prices only), with check dates, US dollar rates and the cost of the materials for a 110 m² bungalow. Written by scripts/materials-index.mjs.";
if (store.issues.some((i) => i.month === month) && !force) {
  console.log(`Issue ${month} already exists. Nothing to do (use --force to replace it).`);
  process.exit(0);
}
const midmarket = read("data/midmarket.json");
try { applyOverrides(midmarket, read("data/mid-overrides.json")); } catch {}
const issue = snapshotIssue({ buildCosts: read("data/build-costs.json"), rates: midmarket.rates || {}, fxAt: midmarket.overrideAt || midmarket.updatedAt, month, published: today });
const n = Object.keys(issue.countries).length;
if (n < 5) { console.error(`Only ${n} countries have prices: not writing an issue.`); process.exit(1); }
store.issues = store.issues.filter((i) => i.month !== month).concat(issue).sort((a, b) => a.month.localeCompare(b.month));
fs.writeFileSync(file, JSON.stringify(store, null, 1) + "\n");
console.log(`Wrote issue ${month}: ${n} countries, ${Object.values(issue.countries).filter((c) => c.complete).length} with all six prices.`);
