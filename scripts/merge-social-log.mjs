// Merge two copies of data/social/log.json (this run's and the one now on GitHub) so no attempt is lost
// when two posting runs finish close together (21 Nov 2026: a rebase conflict dropped a run's log).
// Attempts are matched on time, platform, type, idem key and status; a match keeps both copies' fields
// (this run's win), anything new from either side is kept, and the result is sorted by time.
//   node scripts/merge-social-log.mjs <this-run-log> <log-on-github>   (writes the second file)
import fs from "node:fs";
const [mine, theirs] = process.argv.slice(2);
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return { attempts: [] }; } };
const a = read(mine), b = read(theirs);
const key = (x) => [x.at, x.platform, x.type, x.idem, x.status].join("|");
const out = new Map();
for (const x of b.attempts || []) out.set(key(x), x);
for (const x of a.attempts || []) out.set(key(x), { ...(out.get(key(x)) || {}), ...x });
const attempts = [...out.values()].sort((p, q) => String(p.at).localeCompare(String(q.at)));
fs.writeFileSync(theirs, JSON.stringify({ ...b, ...a, attempts }, null, 2) + "\n");
console.log(`social log: ${(a.attempts || []).length} here + ${(b.attempts || []).length} on GitHub -> ${attempts.length}`);
