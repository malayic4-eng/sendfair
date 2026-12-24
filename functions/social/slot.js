// The 19:30 Nairobi posting slot (owner, 23 Dec 2026: "all posts to go out at exactly 7.30 pm Kenyan
// time... never a minute late or early"). GitHub prepares the day's posts hours early
// (scripts/social-slot.mjs) and hands the Instagram containers, and the Facebook posts that Meta will
// publish at 19:30, to this Worker. The Worker's cron fires at 16:29 UTC (Cloudflare cron triggers fire
// within about a minute of their time), waits to 16:30:00 and publishes:
//   1. each Instagram container (media_publish takes a second or two),
//   2. YouTube Shorts / TikTok (post.js; YouTube was uploaded earlier with publishAt 16:30),
//   3. after about a minute, the first comment under each post (Instagram and Facebook).
// Later cron runs that evening retry anything that failed.
//
// KV keys:
//   social:slot:<date>     {slot, pageId, items: {key: item}}  (3 days)
//   social:meta:token      {token, pageId, at}  the Page token GitHub sent with its last queue (3 days;
//                          never logged or shown; only used for the calls above)
//   social:meta:page       the Page id this Worker posts for (pinned by the first valid queue)
import { getJSON, putJSON, nairobiDate } from "./store.js";

const VERSION = "v22.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;
const DAY = 86400;
const COMMENT_DELAY_MS = 60 * 1000;      // a Reel may still be settling right after it goes live
const PUBLISHING_STALE_MS = 10 * 60 * 1000;
const MAX_TRIES = 6;

// postAtUtc: config.socialPostAtUtc, passed in by src/worker.js (default 16:30 UTC = 19:30 Nairobi).
export function slotUtc(postAtUtc) {
  const t = String(postAtUtc || "16:30");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : "16:30";
}
export const slotTime = (date, postAtUtc) => Date.parse(`${date}T${slotUtc(postAtUtc)}:00Z`);

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const DIGITS = /^\d{5,25}$/;
const OBJECT_ID = /^\d{5,25}(_\d{5,25})?$/;
const KEY = /^[a-z][a-z0-9-]{2,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (e) => String((e && e.message) || e || "").replace(/access_token=[^&\s"]+/g, "access_token=…").slice(0, 300);

async function graph(fetchImpl, path, token, body) {
  const url = `${GRAPH}/${path}${body ? "" : (path.includes("?") ? "&" : "?") + "access_token=" + encodeURIComponent(token)}`;
  const res = await fetchImpl(url, body ? { method: "POST", body: new URLSearchParams({ ...body, access_token: token }) } : undefined);
  let j = {};
  try { j = await res.json(); } catch {}
  if (!res.ok || j.error) throw new Error((j.error && j.error.message) || `HTTP ${res.status}`);
  return j;
}

// The token must open the Page it names, the Page must be the one this Worker posts for (env.FB_PAGE_ID,
// else the first Page that ever queued), and every Instagram account in the queue must be that
// Page's own. Anyone who passes this can already post to the Page with the token they hold.
async function checkToken(env, { pageId, token, igIds = [] }, fetchImpl) {
  if (!DIGITS.test(String(pageId || "")) || typeof token !== "string" || token.length < 20 || token.length > 1000) return "bad page or token";
  const pinned = env.FB_PAGE_ID || (await env.SENDFAIR_KV.get("social:meta:page"));
  if (pinned && String(pinned) !== String(pageId)) return "not this site's Page";
  let page;
  try { page = await graph(fetchImpl, `${pageId}?fields=id,instagram_business_account`, token); } catch (e) { return "token check failed: " + clean(e); }
  if (String(page.id) !== String(pageId)) return "token is not for this Page";
  const ig = page.instagram_business_account && String(page.instagram_business_account.id);
  if (igIds.some((x) => String(x) !== ig)) return "Instagram account is not this Page's";
  if (!pinned) await env.SENDFAIR_KV.put("social:meta:page", String(pageId));
  return "";
}

function cleanItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = String(raw.key || "");
  if (!KEY.test(key)) return null;
  const comment = typeof raw.comment === "string" ? raw.comment.slice(0, 2200) : "";
  if (raw.platform === "instagram" && raw.action === "publish" && DIGITS.test(String(raw.igUserId)) && DIGITS.test(String(raw.creationId))) {
    return { key, platform: "instagram", action: "publish", igUserId: String(raw.igUserId), creationId: String(raw.creationId), comment };
  }
  if (raw.platform === "facebook" && raw.action === "comment" && OBJECT_ID.test(String(raw.objectId))) {
    return { key, platform: "facebook", action: "comment", objectId: String(raw.objectId), comment };
  }
  return null;
}

// POST /api/social/queue {date, pageId, token, items}: keep the day's prepared posts for 19:30.
// GET  /api/social/queue?date=&pageId= (Authorization: Bearer <token>): what was posted (post ids only).
export async function handleQueue(request, env, { now = Date.now(), fetchImpl = fetch, postAtUtc = "" } = {}) {
  const kv = env.SENDFAIR_KV;
  if (!kv) return json({ ok: false, error: "storage not connected" }, 503);
  if (request.method === "GET") {
    const u = new URL(request.url);
    const date = u.searchParams.get("date") || "";
    const pageId = u.searchParams.get("pageId") || "";
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!DATE.test(date)) return json({ ok: false, error: "bad date" }, 400);
    const bad = await checkToken(env, { pageId, token }, fetchImpl);
    if (bad) return json({ ok: false, error: bad }, 403);
    const rec = (await getJSON(kv, `social:slot:${date}`)) || { items: {} };
    const items = Object.fromEntries(Object.entries(rec.items || {}).map(([k, it]) => [k, { status: it.status || "waiting", postId: it.postId || "", commentId: it.commentId || "", at: it.at || "", error: it.error || "" }]));
    return json({ ok: true, date, slot: rec.slot || slotTime(date, postAtUtc), items });
  }
  if (request.method !== "POST") return json({ ok: false, error: "use POST" }, 405);
  const text = await request.text();
  if (text.length > 30000) return json({ ok: false, error: "too large" }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ ok: false, error: "bad JSON" }, 400); }
  const date = String(body.date || "");
  // Only today's or tomorrow's Nairobi date, and only before that day's slot.
  if (!DATE.test(date) || ![nairobiDate(now), nairobiDate(now + DAY * 1000)].includes(date)) return json({ ok: false, error: "date must be today or tomorrow (Nairobi)" }, 400);
  const slot = slotTime(date, postAtUtc);
  if (now >= slot - 60 * 1000) return json({ ok: false, error: "too close to the posting time; post directly" }, 409);
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 10).map(cleanItem);
  if (!items.length || items.some((x) => !x)) return json({ ok: false, error: "bad items" }, 400);
  const bad = await checkToken(env, { pageId: body.pageId, token: body.token, igIds: items.filter((x) => x.platform === "instagram").map((x) => x.igUserId) }, fetchImpl);
  if (bad) return json({ ok: false, error: bad }, 403);
  const key = `social:slot:${date}`;
  const rec = (await getJSON(kv, key)) || { slot, pageId: String(body.pageId), items: {} };
  for (const it of items) {
    const old = rec.items[it.key];
    // A post already published (or being published) is never replaced.
    if (old && (old.status === "posted" || old.status === "publishing")) continue;
    rec.items[it.key] = { ...it, status: "waiting", queuedAt: now };
  }
  rec.slot = slot;
  await putJSON(kv, key, rec, 3 * DAY);
  await putJSON(kv, "social:meta:token", { token: body.token, pageId: String(body.pageId), at: now }, 3 * DAY);
  return json({ ok: true, date, slot, items: items.map((x) => x.key) });
}

// Publishes and comments for today's slot. Runs on every SLOT_CRON tick; does nothing before the
// slot. The tick just before the slot waits for it, so the posts go out on the minute.
export async function runSlot(env, { now = Date.now(), clock = () => Date.now(), fetchImpl = fetch, sleep = sleepDefault, afterPublish = null, postAtUtc = "" } = {}) {
  const kv = env.SENDFAIR_KV;
  const out = {};
  if (!kv) return out;
  const date = nairobiDate(now);
  const slot = slotTime(date, postAtUtc);
  if (now < slot - 2 * 60 * 1000) return { slot: "before" };
  if (now < slot) await sleep(slot - now);
  const key = `social:slot:${date}`;
  let rec = await getJSON(kv, key);
  const tok = await getJSON(kv, "social:meta:token");
  const save = () => putJSON(kv, key, rec, 3 * DAY);
  if (rec && rec.items && tok && tok.token) {
    // 1. Instagram: publish each ready container.
    for (const it of Object.values(rec.items)) {
      if (it.platform !== "instagram" || it.action !== "publish") continue;
      if (it.status === "posted") continue;
      if (it.status === "publishing" && clock() - (it.startedAt || 0) < PUBLISHING_STALE_MS) continue;
      if (it.status === "publishing") { it.status = "failed"; it.error = "an earlier publish was interrupted; check Instagram before posting again"; it.interrupted = true; await save(); continue; }
      if (it.interrupted || (it.tries || 0) >= MAX_TRIES) continue;
      it.status = "publishing"; it.startedAt = clock(); it.tries = (it.tries || 0) + 1;
      await save();
      try {
        let r;
        try { r = await graph(fetchImpl, `${it.igUserId}/media_publish`, tok.token, { creation_id: it.creationId }); }
        catch (e) { await sleep(5000); r = await graph(fetchImpl, `${it.igUserId}/media_publish`, tok.token, { creation_id: it.creationId }); }
        Object.assign(it, { status: "posted", postId: String(r.id), at: new Date(clock()).toISOString(), error: "" });
      } catch (e) { Object.assign(it, { status: "failed", error: clean(e) }); }
      await save();
      out[it.key] = it.status;
    }
  }
  // 2. YouTube / TikTok (post.js) go out now too.
  if (afterPublish) { try { out.others = await afterPublish(); } catch (e) { out.others = "failed: " + clean(e); } }
  // 3. First comments, once the posts have settled (Facebook publishes its own at the slot).
  rec = await getJSON(kv, key);
  if (!rec || !rec.items || !tok || !tok.token) return out;
  const wantComment = Object.values(rec.items).filter((it) => !it.commentId && (it.commentTries || 0) < MAX_TRIES && ((it.platform === "instagram" && it.status === "posted") || it.platform === "facebook"));
  if (!wantComment.length) return out;
  const wait = slot + COMMENT_DELAY_MS - clock();
  if (wait > 0) await sleep(wait);
  for (const it of wantComment) {
    const target = it.platform === "instagram" ? it.postId : it.objectId;
    if (!it.comment) {
      if (it.platform === "facebook") Object.assign(it, { status: "posted", postId: it.objectId, at: new Date(slot).toISOString() });
      continue;
    }
    it.commentTries = (it.commentTries || 0) + 1;
    try {
      const c = await graph(fetchImpl, `${target}/comments`, tok.token, { message: it.comment });
      it.commentId = String(c.id);
      // For Facebook a comment that goes on proves the post is live.
      if (it.platform === "facebook") Object.assign(it, { status: "posted", postId: it.objectId, at: new Date(slot).toISOString(), error: "" });
    } catch (e) { it.commentError = clean(e); }
    out[it.key + ":comment"] = it.commentId ? "posted" : "failed";
  }
  await save();
  return out;
}
