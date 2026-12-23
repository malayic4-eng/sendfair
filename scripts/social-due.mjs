// Should this scheduled run prepare a post? (owner, 23 Dec 2026: every post at 19:30 Nairobi.)
// The social workflows now run several times from 12:10 Nairobi so that at least one starts in time
// (GitHub starts scheduled runs late or drops them). The first run prepares the day's posts; the
// others find them already handed over or posted and stop here, before rendering anything.
// Usage: node scripts/social-due.mjs reel|facebook|carousel   (writes go=true|false to GITHUB_OUTPUT)
import fs from "node:fs";
import { postDate } from "./social-content.mjs";

const kind = process.argv[2] || "reel";
const event = process.env.GITHUB_EVENT_NAME || "";
const date = postDate(new Date(), event);
let log = { attempts: [] };
try { log = JSON.parse(fs.readFileSync("data/social/log.json", "utf8")); } catch {}
const DONE = new Set(["posted", "queued", "scheduled", "manual"]);
const today = (log.attempts || []).filter((a) => a.date === date && DONE.has(a.status));
const has = (fn) => today.some(fn);

export function due(kindArg = kind) {
  if (event && event !== "schedule") return { go: true, why: "manual run" };
  if (kindArg === "facebook") return has((a) => a.platform === "facebook" && a.type === "reel") ? { go: false, why: `Facebook Reel for ${date} already set` } : { go: true, why: `Facebook Reel for ${date} still to prepare` };
  if (kindArg === "carousel") return has((a) => a.platform === "instagram" && a.type === "carousel" && String(a.template || "").startsWith("carousel-")) ? { go: false, why: `carousel for ${date} already set` } : { go: true, why: `carousel for ${date} still to prepare` };
  return has((a) => a.platform === "instagram" && (a.type === "reel" || (a.type === "image" && a.fallback) || (a.type === "carousel" && !String(a.template || "").startsWith("carousel-")))) ? { go: false, why: `Instagram Reel for ${date} already set` } : { go: true, why: `Reel for ${date} still to prepare` };
}

const r = due();
console.log(`${r.go ? "Go" : "Nothing to do"}: ${r.why}`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `go=${r.go}\ndate=${date}\n`);
