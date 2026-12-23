// The one posting time for every SendFair social post (owner, 23 Dec 2026: "all posts to go out at
// exactly 7.30 pm Kenyan time... never a minute late or early").
//
// GitHub starts scheduled runs late (median ~27 min, 3–6.5 h seen in Dec 2026, sometimes not at all),
// so a workflow can't post on the minute by itself. Instead the workflows run early (from 12:10
// Nairobi) and only *prepare* each post; the post itself goes out at config.socialPostAtUtc
// (16:30 UTC = 19:30 Nairobi, no daylight saving) through something that keeps time:
//   - Facebook: Meta's own scheduler (video_reels finish with video_state SCHEDULED, or a feed post
//     with scheduled_publish_time). Needs at least 10 minutes' notice, so FB_LEAD_MS is 12 minutes.
//   - Instagram: the API has no scheduling, so the container is made and processed early (it keeps
//     for 24 h) and handed to the Worker (POST /api/social/queue). The Worker's cron fires at 16:29
//     UTC, waits to 16:30:00 and calls media_publish, then adds the first comments.
//   - YouTube and TikTok: the Worker (functions/social/post.js, slot.js).
// A run that prepares too late to hand over posts straight away (the old behaviour), and one that is
// a couple of minutes early waits in the runner and posts on the minute itself.
import fs from "node:fs";
import { createHash } from "node:crypto";

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
let config = {};
try { config = read("config.json"); } catch {}

export const FB_LEAD_MS = 12 * 60 * 1000;   // Meta: scheduled_publish_time must be > 10 min ahead
export const QUEUE_LEAD_MS = 2 * 60 * 1000; // the Worker reads its queue at 16:29 UTC
export const MAX_WAIT_MS = 5.5 * 3600 * 1000; // a GitHub job may run 6 h; never wait longer than this

export function slotUtc(cfg = config) {
  const t = String((cfg && cfg.socialPostAtUtc) || "16:30");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : "16:30";
}
// The posting moment for a post date (YYYY-MM-DD, Nairobi), in ms since 1970.
export function slotTime(date, cfg = config) {
  return Date.parse(`${date}T${slotUtc(cfg)}:00Z`);
}
export function nairobiClock(ms) {
  return new Date(ms + 3 * 3600 * 1000).toISOString().slice(11, 16);
}

// A clock the tests can drive: SOCIAL_NOW (ISO) fixes the start time and SOCIAL_FAKE_SLEEP=1 makes
// sleeps instant (they move the fake clock on instead).
let fakeOffset = 0, fakeFrom = "";
export function now() {
  if ((process.env.SOCIAL_NOW || "") !== fakeFrom) { fakeFrom = process.env.SOCIAL_NOW || ""; fakeOffset = 0; }
  const base = fakeFrom ? Date.parse(fakeFrom) : Date.now();
  return base + fakeOffset;
}
export async function sleepUntil(t) {
  const ms = Math.max(0, t - now());
  if (!ms) return;
  if (process.env.SOCIAL_FAKE_SLEEP === "1" && process.env.SOCIAL_NOW) { fakeOffset += ms; return; }
  await new Promise((r) => setTimeout(r, ms));
}

// What a run should do with a post for `date`, given how much notice the platform needs:
//   "schedule" hand it to the platform's scheduler or the Worker (enough notice),
//   "wait"     too close to hand over: wait in this run and post on the minute,
//   "now"      the time has passed (or POST_NOW=1): post straight away.
export function mode(date, leadMs, t = now()) {
  if (process.env.POST_NOW === "1") return "now";
  const slot = slotTime(date);
  if (t >= slot) return "now";
  if (slot - t >= leadMs) return "schedule";
  return "wait";
}

const site = () => (process.env.SOCIAL_QUEUE_URL || `${String(config.siteUrl || "https://sendfair.africa").replace(/\/+$/, "")}/api/social/queue`);

// Hands prepared posts to the Worker. items: [{key, platform, action: "publish"|"comment", igUserId,
// creationId, objectId, comment, idem}]. The Worker checks the token against the Page before it keeps
// anything. Returns {ok, error}.
export async function queueToWorker({ date, pageId, token, items }) {
  try {
    const res = await fetch(site(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, pageId, token, slot: slotTime(date), items }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok) return { ok: false, error: `queue HTTP ${res.status}: ${j.error || "no details"}` };
    return { ok: true, slot: j.slot };
  } catch (e) { return { ok: false, error: "queue: " + (e.message || e) }; }
}

// What the Worker did with a day's queue: {items: {key: {status, postId, commentId, at, error}}}.
export async function workerResults({ date, pageId, token }) {
  try {
    const res = await fetch(`${site()}?date=${encodeURIComponent(date)}&pageId=${encodeURIComponent(pageId)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// Copies what the Worker posted into data/social/log.json (the weekly report and the idempotency
// checks read the log): each "queued"/"scheduled" entry of the last 7 days whose post is now live
// gets a "posted" entry with the same idem and the real post id, and each posted first comment gets
// its comment entry. Safe to run again: it only adds what is missing.
// only(attempt): which entries this run syncs (runs that can overlap each sync their own, so no
// entry is added twice).
export async function syncFromWorker(log, record, { pageId, token, today = new Date(now()).toISOString().slice(0, 10), only = () => true }) {
  const attempts = log.attempts || [];
  const isPosted = (k) => attempts.some((a) => a.idem === k && a.status === "posted");
  const since = Date.parse(today) - 7 * 86400000;
  const waiting = attempts.filter((a) => (a.status === "queued" || a.status === "scheduled") && a.slotKey && Date.parse(a.date) >= since && !isPosted(a.idem) && only(a));
  const dates = [...new Set(waiting.map((a) => a.date))];
  let added = 0;
  for (const date of dates) {
    const r = await workerResults({ date, pageId, token });
    if (!r || !r.items) continue;
    for (const a of waiting.filter((x) => x.date === date)) {
      const res = r.items[a.slotKey];
      if (!res) continue;
      if (res.status === "posted" && res.postId && !isPosted(a.idem)) {
        record({ date: a.date, template: a.template, route: a.route, platform: a.platform, type: a.type, status: "posted", postId: res.postId, idem: a.idem, link: a.link || "", via: "worker", publishedAt: res.at || "", ...(a.audioId ? { audioId: a.audioId, audio: a.audio } : {}) });
        added++;
      }
      // Same key as firstComments() in social-publish.mjs / social-carousel.mjs, so no comment is posted twice.
      const on = res.postId || a.postId;
      const ck = on ? createHash("sha256").update(`comment|${a.platform}|${a.idem}|${on}`).digest("hex").slice(0, 16) : "";
      if (res.commentId && ck && !isPosted(ck)) {
        record({ date: a.date, template: a.template, route: a.route, platform: a.platform, type: "comment", status: "posted", postId: res.commentId, on, onType: a.type, idem: ck, link: a.link || "", via: "worker" });
        added++;
      }
    }
  }
  return added;
}
