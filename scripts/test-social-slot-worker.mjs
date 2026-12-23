// Tests the Worker side of the 19:30 Nairobi posting slot (functions/social/slot.js, post.js): the
// queue only takes a token that opens this Page (and its own Instagram account), keeps it out of the
// results, publishes Instagram at 16:30:00 UTC and not a second before, adds the first comments a
// minute later, never publishes twice, and YouTube is uploaded ahead with publishAt while TikTok waits
// for the slot. In-memory KV, stubbed fetch and a fake clock; nothing leaves the machine.
import test from "node:test";
import assert from "node:assert/strict";
import { handleQueue, runSlot, slotTime } from "../functions/social/slot.js";
import { runSocialCron } from "../functions/social/post.js";

const DATE = "2026-12-24";
const SLOT = Date.UTC(2026, 11, 24, 16, 30);
const SITE = "https://sendfair.africa";
const BASE = "https://media.example";
const TOKEN = "PAGE-TOKEN-" + "x".repeat(30);

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(k) { return this.map.has(k) ? this.map.get(k) : null; }
  async put(k, v) { this.map.set(k, String(v)); }
  async delete(k) { this.map.delete(k); }
}
const J = (kv, k) => JSON.parse(kv.map.get(k));
const jsonRes = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

// Fake Graph API with a fake clock: records the clock time of every call.
function graph(clock, { igPublishFails = 0, commentFails = false } = {}) {
  const calls = [];
  let fails = igPublishFails;
  const f = async (url, init = {}) => {
    const u = new URL(String(url));
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : {};
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), body, at: clock() });
    const p = u.pathname.replace(/^\/v[\d.]+/, "");
    if (p === "/111222333" && !init.method) {
      if (u.searchParams.get("access_token") !== TOKEN) return jsonRes({ error: { message: "Invalid OAuth access token" } }, 400);
      return jsonRes({ id: "111222333", instagram_business_account: { id: "999888777" } });
    }
    if (p === "/999888777/media_publish") { if (fails > 0) { fails--; return jsonRes({ error: { message: "Media ID is not available" } }, 400); } return jsonRes({ id: "17890000000001" }); }
    if (/\/comments$/.test(p)) return commentFails ? jsonRes({ error: { message: "not live" } }, 400) : jsonRes({ id: "C" + calls.length });
    return jsonRes({ error: { message: "unexpected " + p } }, 400);
  };
  f.calls = calls;
  return f;
}
const queueReq = (body) => new Request(`${SITE}/api/social/queue`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const items = [
  { key: "instagram-reel", platform: "instagram", action: "publish", igUserId: "999888777", creationId: "18000000000001", comment: "Compare 👉 https://sendfair.africa/?ref=ig" },
  { key: "facebook-reel", platform: "facebook", action: "comment", objectId: "122000000000001", comment: "Compare 👉 https://sendfair.africa/?ref=fb" }
];
const MORNING = Date.UTC(2026, 11, 24, 9, 30);

test("slot time is 16:30 UTC (19:30 Nairobi) by default and follows config", () => {
  assert.equal(slotTime(DATE), SLOT);
  assert.equal(slotTime(DATE, "16:00"), Date.UTC(2026, 11, 24, 16, 0));
  assert.equal(slotTime(DATE, "bad"), SLOT);
});

test("queue: only a token that opens this Page and its own Instagram account is accepted", async () => {
  const env = { SENDFAIR_KV: new MemoryKV() };
  const g = graph(() => MORNING);
  let r = await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: "WRONG-" + "y".repeat(30), items }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 403);
  assert.equal(env.SENDFAIR_KV.map.has(`social:slot:${DATE}`), false);
  r = await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items: [{ ...items[0], igUserId: "555444333" }] }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 403, "someone else's Instagram account");
  r = await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items: [{ key: "x", platform: "instagram" }] }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 400, "bad item");
  r = await handleQueue(queueReq({ date: "2027-01-05", pageId: "111222333", token: TOKEN, items }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 400, "a date far ahead");
  r = await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items }), env, { now: SLOT - 30e3, fetchImpl: g });
  assert.equal(r.status, 409, "too close to 19:30: the workflow posts it itself");
  r = await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.slot, SLOT);
  assert.equal(J(env.SENDFAIR_KV, "social:meta:page"), 111222333);
  // Another Page can't use this Worker afterwards.
  r = await handleQueue(queueReq({ date: DATE, pageId: "444555666", token: TOKEN, items }), env, { now: MORNING, fetchImpl: g });
  assert.equal(r.status, 403);
  // GET: needs the token, never returns it.
  let res = await handleQueue(new Request(`${SITE}/api/social/queue?date=${DATE}&pageId=111222333`), env, { fetchImpl: g });
  assert.equal(res.status, 403);
  res = await handleQueue(new Request(`${SITE}/api/social/queue?date=${DATE}&pageId=111222333`, { headers: { authorization: "Bearer " + TOKEN } }), env, { fetchImpl: g });
  const text = await res.text();
  assert.ok(!text.includes(TOKEN));
  assert.equal(JSON.parse(text).items["instagram-reel"].status, "waiting");
});

async function queued() {
  const env = { SENDFAIR_KV: new MemoryKV() };
  await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items }), env, { now: MORNING, fetchImpl: graph(() => MORNING) });
  return env;
}
function fakeTime(start) {
  let t = start;
  return { clock: () => t, sleep: async (ms) => { t += Math.max(0, ms); } };
}

test("slot: nothing happens before 16:28 UTC", async () => {
  const env = await queued();
  const g = graph(() => 0);
  const out = await runSlot(env, { now: SLOT - 21 * 60e3, fetchImpl: g, sleep: async () => { throw new Error("no wait"); } });
  assert.deepEqual(out, { slot: "before" });
  assert.equal(g.calls.length, 0);
});

test("slot: the 16:29 tick waits, publishes Instagram at 16:30:00 exactly, then comments a minute later", async () => {
  const env = await queued();
  const start = SLOT - 27e3; // Cloudflare fired the 16:29 trigger at 16:29:33
  const t = fakeTime(start);
  const g = graph(t.clock);
  let othersAt = 0;
  const out = await runSlot(env, { now: start, ...t, fetchImpl: g, afterPublish: async () => { othersAt = t.clock(); return "ok"; } });
  const pub = g.calls.find((c) => c.path.endsWith("/999888777/media_publish"));
  assert.ok(pub, "Instagram published");
  assert.equal(pub.at, SLOT, "published at 16:30:00, not before");
  assert.equal(pub.body.creation_id, "18000000000001");
  assert.equal(pub.body.access_token, TOKEN);
  assert.equal(othersAt, SLOT, "YouTube/TikTok go right after");
  const comments = g.calls.filter((c) => /\/comments$/.test(c.path));
  assert.equal(comments.length, 2);
  assert.ok(comments.every((c) => c.at >= SLOT + 60e3));
  assert.ok(comments.some((c) => c.path.endsWith("/17890000000001/comments") && c.body.message.includes("?ref=ig")));
  assert.ok(comments.some((c) => c.path.endsWith("/122000000000001/comments") && c.body.message.includes("?ref=fb")));
  const rec = J(env.SENDFAIR_KV, `social:slot:${DATE}`);
  assert.equal(rec.items["instagram-reel"].status, "posted");
  assert.equal(rec.items["instagram-reel"].postId, "17890000000001");
  assert.equal(rec.items["facebook-reel"].status, "posted", "a comment that goes on proves the Facebook Reel is live");
  assert.equal(out["instagram-reel"], "posted");
  // The 16:49 tick: nothing twice.
  const g2 = graph(() => SLOT + 20 * 60e3);
  await runSlot(env, { now: SLOT + 19 * 60e3, clock: () => SLOT + 19 * 60e3, sleep: async () => {}, fetchImpl: g2 });
  assert.equal(g2.calls.length, 0);
});

test("slot: a refused publish is retried once at once, then by the next ticks; an interrupted one is never repeated", async () => {
  const env = await queued();
  const t = fakeTime(SLOT - 20e3);
  const g = graph(t.clock, { igPublishFails: 1 });
  await runSlot(env, { now: SLOT - 20e3, ...t, fetchImpl: g });
  assert.equal(g.calls.filter((c) => c.path.endsWith("media_publish")).length, 2);
  assert.equal(J(env.SENDFAIR_KV, `social:slot:${DATE}`).items["instagram-reel"].status, "posted");

  const env2 = await queued();
  const t2 = fakeTime(SLOT - 20e3);
  await runSlot(env2, { now: SLOT - 20e3, ...t2, fetchImpl: graph(t2.clock, { igPublishFails: 2 }) });
  assert.equal(J(env2.SENDFAIR_KV, `social:slot:${DATE}`).items["instagram-reel"].status, "failed");
  const g3 = graph(() => SLOT + 20 * 60e3);
  await runSlot(env2, { now: SLOT + 19 * 60e3, clock: () => SLOT + 19 * 60e3, sleep: async () => {}, fetchImpl: g3 });
  assert.equal(J(env2.SENDFAIR_KV, `social:slot:${DATE}`).items["instagram-reel"].status, "posted", "the next tick publishes it");

  // A run that died mid-publish: not repeated (it may have gone out).
  const env3 = await queued();
  const rec = J(env3.SENDFAIR_KV, `social:slot:${DATE}`);
  rec.items["instagram-reel"].status = "publishing"; rec.items["instagram-reel"].startedAt = SLOT;
  await env3.SENDFAIR_KV.put(`social:slot:${DATE}`, JSON.stringify(rec));
  const g4 = graph(() => SLOT + 30 * 60e3);
  await runSlot(env3, { now: SLOT + 29 * 60e3, clock: () => SLOT + 29 * 60e3, sleep: async () => {}, fetchImpl: g4 });
  assert.ok(!g4.calls.some((c) => c.path.endsWith("media_publish")));
  assert.equal(J(env3.SENDFAIR_KV, `social:slot:${DATE}`).items["instagram-reel"].interrupted, true);
  // Re-queuing after it posted never replaces the posted item.
  const env4 = await queued();
  const t5 = fakeTime(SLOT - 10e3);
  await runSlot(env4, { now: SLOT - 10e3, ...t5, fetchImpl: graph(t5.clock) });
  await handleQueue(queueReq({ date: DATE, pageId: "111222333", token: TOKEN, items }), env4, { now: MORNING, fetchImpl: graph(() => MORNING) });
  assert.equal(J(env4.SENDFAIR_KV, `social:slot:${DATE}`).items["instagram-reel"].status, "posted");
});

// YouTube and TikTok (post.js) around the slot.
async function connected() {
  const e = { SENDFAIR_KV: new MemoryKV() };
  for (const p of ["tiktok", "youtube"]) {
    await e.SENDFAIR_KV.put(`social:cfg:${p}`, JSON.stringify({ id: p, secret: "s" }));
    await e.SENDFAIR_KV.put(`social:tok:${p}`, JSON.stringify({ access: "AT-" + p, refresh: "RT", expiresAt: SLOT + 86400e3, connectedAt: MORNING, scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.force-ssl" }));
  }
  return e;
}
function media() {
  const calls = [];
  const video = new Uint8Array(100);
  const f = async (url, init = {}) => {
    url = String(url); calls.push({ url, init });
    if (url.startsWith(`${BASE}/social/${DATE}/manifest.json`)) return jsonRes({ captions: { tiktok: "t", youtube: { title: "Send money #Shorts", description: "d", comment: "Which country? 👇" } } });
    if (url.startsWith(`${BASE}/social/${DATE}/reel`)) return new Response(video, { headers: { "content-length": "100" } });
    if (url.startsWith(`${BASE}/social/`)) return new Response("no", { status: 404 });
    if (url.startsWith("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable")) return new Response("", { status: 200, headers: { location: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc" } });
    if (url.startsWith("https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc")) {
      const meta = JSON.parse(calls.find((c) => c.url.includes("uploadType=resumable")).init.body);
      return jsonRes({ id: "yt1", snippet: { channelTitle: "SendFair" }, status: meta.status });
    }
    if (url.includes("/youtube/v3/commentThreads")) return jsonRes({ id: "c1" });
    if (url.includes("/youtube/v3/")) return jsonRes({ id: "x", items: [] });
    if (url.includes("tiktokapis.com")) return jsonRes({ data: { privacy_level_options: ["SELF_ONLY"], publish_id: "p", upload_url: "https://upload.tiktokapis.com/u", status: "PUBLISH_COMPLETE" }, error: { code: "ok" } });
    return new Response("", { status: 201 });
  };
  f.calls = calls;
  return f;
}

test("YouTube is uploaded ahead with publishAt 16:30 UTC; TikTok waits for the slot", async () => {
  const e = await connected();
  const f = media();
  const out = await runSocialCron(e, { base: BASE, now: Date.UTC(2026, 11, 24, 12, 9), fetchImpl: f, sleep: async () => {} });
  assert.equal(out.youtube, "posted");
  assert.equal(out.tiktok, "waits for the posting time");
  const meta = JSON.parse(f.calls.find((c) => c.url.includes("uploadType=resumable")).init.body);
  assert.deepEqual(meta.status, { privacyStatus: "private", publishAt: "2026-12-24T16:30:00Z", selfDeclaredMadeForKids: false });
  const rec = J(e.SENDFAIR_KV, `posted:youtube:${DATE}`);
  assert.equal(rec.privacy, "scheduled");
  assert.equal(rec.extras.comment, "pending: after the publish time");
  assert.ok(!f.calls.some((c) => c.url.includes("commentThreads")), "no comment on a video that isn't public yet");
  assert.ok(!f.calls.some((c) => c.url.includes("tiktokapis")));
  // 16:09: too close to upload ahead, nothing at all.
  const e2 = await connected();
  const f2 = media();
  const out2 = await runSocialCron(e2, { base: BASE, now: Date.UTC(2026, 11, 24, 16, 20), fetchImpl: f2 });
  assert.equal(out2.youtube, "waits for the posting time");
  assert.equal(f2.calls.length, 0);
  // At the slot: TikTok goes; YouTube's comment once it has been public a minute.
  const f3 = media();
  const out3 = await runSocialCron(e, { base: BASE, now: SLOT, fetchImpl: f3, sleep: async () => {} });
  assert.equal(out3.tiktok, "posted");
  assert.ok(!f3.calls.some((c) => c.url.includes("commentThreads")));
  const f4 = media();
  await runSocialCron(e, { base: BASE, now: SLOT + 19 * 60e3, fetchImpl: f4, sleep: async () => {} });
  assert.ok(f4.calls.some((c) => c.url.includes("commentThreads")), "comment after the publish time");
  assert.equal(J(e.SENDFAIR_KV, `posted:youtube:${DATE}`).extras.comment, "ok");
  assert.ok(!f4.calls.some((c) => c.url.includes("uploadType=resumable")), "never uploaded twice");
});
