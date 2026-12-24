// Flags a ranking leader whose quote is older than later rows on the same busy route.
// Does not invent a new rate. Run after quotes are updated.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const R = require(path.join(ROOT, "src/rank.js"));
const config = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const corridors = JSON.parse(fs.readFileSync(path.join(ROOT, "data/corridors.json"), "utf8"));
const providersFile = JSON.parse(fs.readFileSync(path.join(ROOT, "data/providers.json"), "utf8"));
const quotesFile = JSON.parse(fs.readFileSync(path.join(ROOT, "data/quotes.json"), "utf8"));
const mid = JSON.parse(fs.readFileSync(path.join(ROOT, "data/midmarket.json"), "utf8"));
const providers = Object.fromEntries((providersFile.providers || []).map((p) => [p.id, p]));
const now = Date.now();
const staleH = config.staleAfterHours || 36;
const hideH = config.hideAfterHours || 72;
const GAP_H = 6;
const problems = [];

for (const key of config.priorityRoutes || []) {
  const [sid, ...rest] = key.split("-");
  const s = (corridors.senders || []).find((x) => x.id === sid);
  const r = (corridors.receivers || []).find((x) => x.id === rest.join("-"));
  if (!s || !r) continue;
  const amount = (config.defaultAmounts || {})[s.currency] || 250;
  const rows = R.rank({
    list: (quotesFile.quotes || {})[key] || [],
    providers, amount, payout: "all", payIn: "all", promo: false,
    mid: R.midRate(mid, s.currency, r.currency), now, staleH, hideH,
    handLockH: config.preferAutoAfterHours || config.handLockHours || 6,
    refAmount: amount
  }).filter((x) => !x.stale);
  if (rows.length < 2) continue;
  const lead = rows[0];
  const leadAt = Date.parse(lead.q.checkedAt || 0);
  const newest = Math.max(...rows.map((x) => Date.parse(x.q.checkedAt || 0)).filter((t) => t > 0));
  if (!(leadAt > 0) || !(newest > 0)) continue;
  const gapH = (newest - leadAt) / 3600000;
  if (gapH >= GAP_H) {
    problems.push(`${key}: leader ${lead.p.name} was checked ${((now - leadAt) / 3600000).toFixed(1)} h ago, ${gapH.toFixed(1)} h older than a later row. Recheck the leader.`);
  }
}

if (problems.length) {
  console.error("Leaders to recheck:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exitCode = 1;
} else {
  console.log("No busy-route leader is more than 6 hours older than a later quote.");
}
