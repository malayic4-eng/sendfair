// The 19:30 Nairobi posting slot, GitHub side (scripts/social-slot.mjs, social-publish.mjs,
// social-carousel.mjs, social-due.mjs), against a fake Graph API and a fake Worker queue, with a fake
// clock (SOCIAL_NOW + SOCIAL_FAKE_SLEEP). Checks:
//  - a run hours early schedules the Facebook Reel with Meta for exactly 16:30 UTC and hands the
//    Instagram container to the Worker: nothing is published, no comment is posted, all logged;
//  - a rerun that day prepares nothing again;
//  - a run a minute before 19:30 waits and publishes on the minute itself;
//  - if the Worker can't be reached, an early run gives up (a later run tries again) and a run within
//    a few hours waits and publishes itself at 19:30;
//  - a run after 19:30 posts straight away (the old behaviour);
//  - what the Worker published is copied into the log once, with the same comment keys;
//  - the carousel is handed over the same way;
//  - social-due tells later runs that the day's posts are already set.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { buildPlan } from "./social-content.mjs";
import { slotTime, mode, syncFromWorker, now as slotNow } from "./social-slot.mjs";

const REPO = process.cwd();
const PUBLISH = pathToFileURL(path.join(REPO, "scripts/social-publish.mjs")).href;
const CAROUSEL = pathToFileURL(path.join(REPO, "scripts/social-carousel.mjs")).href;
const fails = [];
let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails.push(msg); console.error("FAIL: " + msg); } };

const DAY = "2026-11-18";
const SLOT = slotTime(DAY);
ok(SLOT === Date.UTC(2026, 10, 18, 16, 30), "the slot is 16:30 UTC = 19:30 Nairobi");

function setup() {
  const plan = buildPlan(new Date(`${DAY}T12:00:00Z`));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sf-slot-"));
  const reelDir = path.join(dir, "data/social/reels", plan.date);
  fs.mkdirSync(path.join(reelDir, "facebook"), { recursive: true });
  fs.writeFileSync(path.join(dir, "data/social/plan.json"), JSON.stringify(plan));
  fs.writeFileSync(path.join(dir, "data/social/schedule.json"), JSON.stringify(plan.schedule));
  fs.writeFileSync(path.join(dir, "data/social/log.json"), JSON.stringify({ attempts: [] }));
  fs.writeFileSync(path.join(reelDir, "reel.mp4"), Buffer.alloc(2048, 1));
  fs.writeFileSync(path.join(reelDir, "facebook", "reel-fb.mp4"), Buffer.alloc(2048, 2));
  const manifest = { date: plan.date, template: plan.template, route: plan.route, captions: plan.reel.captions, links: plan.reel.links, comments: plan.reel.comments, series: plan.reel.series };
  fs.writeFileSync(path.join(reelDir, "manifest.json"), JSON.stringify(manifest));
  fs.writeFileSync(path.join(reelDir, "facebook", "manifest.json"), JSON.stringify(manifest));
  return { dir, plan };
}

// Graph + Worker queue. worker: "ok" | "down". Every call records the fake clock.
function fakeApis({ worker = "ok", results = null } = {}) {
  const calls = [];
  const queued = [];
  let n = 0;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  const f = async (url, init = {}) => {
    const u = new URL(String(url));
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : typeof init.body === "string" ? JSON.parse(init.body) : {};
    const call = { method: init.method || "GET", host: u.host, path: u.pathname, query: Object.fromEntries(u.searchParams), body, at: slotNow(), headers: init.headers || {} };
    calls.push(call);
    if (u.host === "sendfair.africa" && u.pathname === "/api/social/queue") {
      if (worker === "down") return json({ ok: false, error: "down" }, 503);
      if (call.method === "GET") return results ? json(results) : json({ ok: true, items: {} });
      queued.push(body);
      return json({ ok: true, slot: body.slot });
    }
    const p = u.pathname.replace(/^\/v[\d.]+/, "");
    if (u.host === "rupload.facebook.com") return new Response("{}", { status: 200 });
    if (p === "/me/accounts") return json({ data: [{ id: "PAGE1", access_token: "PAGE_TOKEN" }] });
    if (p === "/PAGE1" && call.method === "GET") return json({ instagram_business_account: { id: "IG1" } });
    if (p === "/ig_audio") return json({ data: [] });
    if (p === "/PAGE1/video_reels") return body.upload_phase === "start" ? json({ video_id: "VID" + ++n, upload_url: "https://rupload.facebook.com/x/VID" + n }) : json({ success: true });
    if (p === "/PAGE1/photos") return json({ id: "PHOTO" + ++n, post_id: "PAGE1_" + n });
    if (p === "/PAGE1/feed") return json({ id: "PAGE1_FEED" + ++n });
    if (p === "/IG1/media" && call.method === "POST") return json({ id: "CONT" + ++n });
    if (p === "/IG1/media_publish") return json({ id: "IGMEDIA" + ++n });
    if (/\/comments$/.test(p)) return json({ id: "C" + ++n });
    if (/\/captions$/.test(p)) return json({ success: true });
    if (/^\/CONT\d+$/.test(p)) return json({ status_code: "FINISHED" });
    return json({ error: { message: "unexpected call " + p } }, 400);
  };
  return { calls, queued, f };
}

let runN = 0;
async function run(dir, apis, env = {}, script = PUBLISH, argv = null) {
  const realFetch = globalThis.fetch;
  const saved = {};
  const vars = { FB_PAGE_ID: "PAGE1", FB_PAGE_TOKEN: "USER_TOKEN", R2_PUBLIC_BASE: "https://r2.example", REEL_URL: "https://r2.example/reel.mp4", COVER_URL: "https://r2.example/cover.png", IMAGE_URL: "https://r2.example/image.png", COMMENT_RETRY_MS: "0", DRY_RUN: "0", FORCE_REEL: "0", TIKTOK_ACCESS_TOKEN: "", PUBLISH_PLATFORM: "all", SOCIAL_FAKE_SLEEP: "1", POST_NOW: "0", SOCIAL_QUEUE_URL: "", ...env };
  for (const [k, v] of Object.entries(vars)) { saved[k] = process.env[k]; process.env[k] = v; }
  const savedArgv = process.argv;
  if (argv) process.argv = argv;
  const log = console.log;
  console.log = () => {};
  process.chdir(dir);
  globalThis.fetch = apis.f;
  try { await import(`${script}?run=${++runN}`); }
  finally {
    globalThis.fetch = realFetch;
    process.chdir(REPO);
    console.log = log;
    process.argv = savedArgv;
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  return JSON.parse(fs.readFileSync(path.join(dir, "data/social/log.json"), "utf8")).attempts;
}
const finishCall = (calls) => calls.find((c) => /\/video_reels$/.test(c.path) && c.body.upload_phase === "finish");
const iso = (ms) => new Date(ms).toISOString();

// Mode, with the clock.
process.env.SOCIAL_NOW = `${DAY}T09:30:00Z`;
ok(mode(DAY, 12 * 60e3) === "schedule", "12:30 Nairobi: schedule");
process.env.SOCIAL_NOW = iso(SLOT - 5 * 60e3);
ok(mode(DAY, 12 * 60e3) === "wait" && mode(DAY, 2 * 60e3) === "schedule", "19:25 Nairobi: too late for Facebook's scheduler, fine for the Worker");
process.env.SOCIAL_NOW = iso(SLOT);
ok(mode(DAY, 0) === "now", "19:30 and after: now");
process.env.POST_NOW = "1"; process.env.SOCIAL_NOW = `${DAY}T09:30:00Z`;
ok(mode(DAY, 0) === "now", "POST_NOW=1: now");
delete process.env.POST_NOW;

// 1. Early run (12:30 Nairobi), everything in one run.
{
  const { dir, plan } = setup();
  const a = fakeApis();
  const log = await run(dir, a, { SOCIAL_NOW: `${DAY}T09:30:00Z` });
  const fin = finishCall(a.calls);
  ok(fin && fin.body.video_state === "SCHEDULED" && fin.body.scheduled_publish_time === String(SLOT / 1000), "Facebook Reel scheduled with Meta for exactly 16:30:00 UTC");
  ok(!a.calls.some((c) => c.path.endsWith("/media_publish")), "Instagram not published early");
  ok(!a.calls.some((c) => /\/comments$/.test(c.path)), "no comment posted early");
  const items = a.queued.flatMap((q) => q.items);
  const ig = items.find((i) => i.key === "instagram-reel");
  ok(ig && ig.action === "publish" && ig.igUserId === "IG1" && /^CONT\d+$/.test(ig.creationId) && ig.comment === plan.reel.comments.instagram, "Instagram container handed to the Worker with its first comment");
  const fb = items.find((i) => i.key === "facebook-reel");
  ok(fb && fb.action === "comment" && /^VID\d+$/.test(fb.objectId) && fb.comment.includes(plan.reel.links.facebook), "Facebook first comment handed to the Worker");
  ok(a.queued.every((q) => q.token === "PAGE_TOKEN" && q.pageId === "PAGE1" && q.date === DAY && q.slot === SLOT), "queue carries the Page token, the date and the slot");
  ok(log.some((x) => x.platform === "instagram" && x.type === "reel" && x.status === "queued" && x.slotKey === "instagram-reel" && x.scheduledFor === iso(SLOT)), "Instagram logged as queued for 19:30");
  ok(log.some((x) => x.platform === "facebook" && x.type === "reel" && x.status === "scheduled" && x.slotKey === "facebook-reel"), "Facebook logged as scheduled");
  ok(!log.some((x) => x.status === "posted"), "nothing logged as posted yet");
  // Rerun the same day: nothing prepared twice.
  const b = fakeApis();
  await run(dir, b, { SOCIAL_NOW: `${DAY}T11:30:00Z` });
  ok(!b.calls.some((c) => /video_reels|\/IG1\/media/.test(c.path)) && b.queued.length === 0, "a later run that day prepares nothing again");

  // The Worker published at 19:30: the next day's run copies the results into the log, once.
  const igA = log.find((x) => x.slotKey === "instagram-reel"), fbA = log.find((x) => x.slotKey === "facebook-reel");
  const results = { ok: true, items: { "instagram-reel": { status: "posted", postId: "IGLIVE1", commentId: "IGC1", at: iso(SLOT) }, "facebook-reel": { status: "posted", postId: fbA.postId, commentId: "FBC1", at: iso(SLOT) } } };
  const logObj = { attempts: log };
  const added = [];
  const rec = (x) => { added.push(x); logObj.attempts.push(x); };
  process.env.SOCIAL_NOW = `${DAY}T23:00:00Z`;
  globalThis.__realFetch = globalThis.fetch;
  const c = fakeApis({ results });
  globalThis.fetch = c.f;
  const n = await syncFromWorker(logObj, rec, { pageId: "PAGE1", token: "PAGE_TOKEN" });
  const n2 = await syncFromWorker(logObj, rec, { pageId: "PAGE1", token: "PAGE_TOKEN" });
  globalThis.fetch = globalThis.__realFetch;
  ok(n === 4 && n2 === 0, `sync adds the two posts and two comments once (got ${n}, then ${n2})`);
  ok(added.some((x) => x.platform === "instagram" && x.type === "reel" && x.status === "posted" && x.postId === "IGLIVE1" && x.idem === igA.idem), "Instagram Reel now logged as posted with its real id");
  const ck = createHash("sha256").update(`comment|instagram|${igA.idem}|IGLIVE1`).digest("hex").slice(0, 16);
  ok(added.some((x) => x.type === "comment" && x.idem === ck), "Instagram comment logged under the key firstComments() uses");
  ok(c.calls.some((x) => x.method === "GET" && x.headers.authorization === "Bearer PAGE_TOKEN"), "results read with the token");
}

// 2. A run a minute before 19:30: waits and publishes on the minute itself.
{
  const { dir } = setup();
  const a = fakeApis();
  const log = await run(dir, a, { SOCIAL_NOW: iso(SLOT - 60e3) });
  const pub = a.calls.find((c) => c.path.endsWith("/IG1/media_publish"));
  const fin = finishCall(a.calls);
  ok(pub && pub.at === SLOT, "Instagram published at 19:30:00 by the run itself");
  ok(fin && fin.body.video_state === "PUBLISHED" && fin.at >= SLOT && fin.at < SLOT + 60e3, "Facebook Reel published within the 19:30 minute by the run itself");
  ok(a.queued.length === 0, "nothing handed to the Worker that close to the slot");
  ok(log.filter((x) => x.type === "reel" && x.status === "posted").length === 2, "both Reels logged as posted");
  ok(a.calls.filter((c) => /\/comments$/.test(c.path)).every((c) => c.at >= SLOT), "comments after 19:30");
}

// 3. The Worker can't be reached.
{
  // Hours early: Instagram not posted (a later run tries again), never early.
  const { dir } = setup();
  const a = fakeApis({ worker: "down" });
  const log = await run(dir, a, { SOCIAL_NOW: `${DAY}T09:30:00Z`, PUBLISH_PLATFORM: "others" });
  ok(!a.calls.some((c) => c.path.endsWith("/media_publish")), "Worker down, 7 h early: nothing published early");
  ok(log.some((x) => x.platform === "instagram" && x.type === "reel" && x.status === "failed" && /next run/.test(x.error)), "logged as failed so a later run tries again");
  // 2 h early: the run waits and publishes at 19:30 itself.
  const b = fakeApis({ worker: "down" });
  const log2 = await run(dir, b, { SOCIAL_NOW: iso(SLOT - 2 * 3600e3), PUBLISH_PLATFORM: "others" });
  const pub = b.calls.find((c) => c.path.endsWith("/IG1/media_publish"));
  ok(pub && pub.at === SLOT, "Worker down, 2 h early: published at 19:30:00 by the run");
  ok(log2.some((x) => x.platform === "instagram" && x.type === "reel" && x.status === "posted"), "and logged as posted");
}
{
  // Facebook: scheduled with Meta all the same; the run waits to add the first comment after 19:30.
  const { dir } = setup();
  const a = fakeApis({ worker: "down" });
  const log = await run(dir, a, { SOCIAL_NOW: iso(SLOT - 3600e3), PUBLISH_PLATFORM: "facebook", REEL_URL: "", COVER_URL: "", IMAGE_URL: "" });
  const fin = finishCall(a.calls);
  const com = a.calls.find((c) => /\/VID\d+\/comments$/.test(c.path));
  ok(fin && fin.body.video_state === "SCHEDULED", "Worker down: Facebook still scheduled with Meta");
  ok(com && com.at >= SLOT + 60e3, "Worker down: the run adds the Facebook comment itself after 19:30");
  ok(log.some((x) => x.platform === "facebook" && x.type === "reel" && x.status === "posted"), "Facebook Reel logged as posted after the slot");
}

// 4. A late run (after 19:30): straight away, as before.
{
  const { dir } = setup();
  const a = fakeApis();
  const log = await run(dir, a, { SOCIAL_NOW: iso(SLOT + 3 * 3600e3) });
  ok(finishCall(a.calls).body.video_state === "PUBLISHED" && a.calls.some((c) => c.path.endsWith("/media_publish")) && a.queued.length === 0, "late run posts at once");
  ok(log.filter((x) => x.type === "reel" && x.status === "posted").length === 2, "late run logs both as posted");
}

// 5. Carousel: the container is handed over too.
{
  const { dir } = setup();
  // social-carousel.mjs reads the site data at import: link the repo's files into the temp folder.
  fs.symlinkSync(path.join(REPO, "config.json"), path.join(dir, "config.json"));
  for (const f of fs.readdirSync(path.join(REPO, "data"))) if (f !== "social" && !fs.existsSync(path.join(dir, "data", f))) fs.symlinkSync(path.join(REPO, "data", f), path.join(dir, "data", f));
  for (const f of fs.readdirSync(path.join(REPO, "data/social"))) if (!fs.existsSync(path.join(dir, "data/social", f))) fs.symlinkSync(path.join(REPO, "data/social", f), path.join(dir, "data/social", f));
  const cdir = path.join(dir, "data/social/carousels", DAY);
  fs.mkdirSync(cdir, { recursive: true });
  fs.writeFileSync(path.join(cdir, "manifest.json"), JSON.stringify({ date: DAY, route: "kenya-land", template: "carousel-land", url: "https://sendfair.africa/guides/buying-land/kenya/", slidesFiles: ["slide-1.jpg", "slide-2.jpg", "slide-3.jpg"], captions: { instagram: "ig", facebook: "fb" }, comments: { instagram: "Full guide 👉 https://sendfair.africa/guides/buying-land/kenya/?ref=ig", facebook: "fb comment" } }));
  const a = fakeApis();
  const log = await run(dir, a, { SOCIAL_NOW: `${DAY}T09:30:00Z`, GITHUB_EVENT_NAME: "workflow_dispatch" }, CAROUSEL, [process.argv[0], path.join(REPO, "scripts/social-carousel.mjs"), "--publish"]);
  const q = a.queued.flatMap((x) => x.items).find((i) => i.key === "instagram-carousel");
  ok(q && q.action === "publish" && /^CONT\d+$/.test(q.creationId) && q.comment.includes("?ref=ig"), "carousel container handed to the Worker with its comment");
  ok(!a.calls.some((c) => c.path.endsWith("/media_publish") || /\/comments$/.test(c.path)), "carousel: nothing published early");
  ok(log.some((x) => x.platform === "instagram" && x.type === "carousel" && x.status === "queued" && x.template === "carousel-land"), "carousel logged as queued");
}

// 6. social-due: later scheduled runs see the day as set.
{
  const { dir } = setup();
  fs.writeFileSync(path.join(dir, "data/social/log.json"), JSON.stringify({ attempts: [
    { date: "2026-11-18", platform: "instagram", type: "reel", status: "queued", template: "route" },
    { date: "2026-11-18", platform: "facebook", type: "reel", status: "failed", template: "route" }
  ] }));
  const DUE = pathToFileURL(path.join(REPO, "scripts/social-due.mjs")).href;
  const outFile = path.join(dir, "out.txt");
  const check = async (kind, event, at) => {
    fs.writeFileSync(outFile, "");
    const saved = [process.argv, process.env.GITHUB_EVENT_NAME, process.env.GITHUB_OUTPUT];
    process.argv = [process.argv[0], "social-due.mjs", kind];
    process.env.GITHUB_EVENT_NAME = event; process.env.GITHUB_OUTPUT = outFile;
    const realDate = Date;
    globalThis.Date = class extends realDate { constructor(...a) { super(...(a.length ? a : [realDate.parse(at)])); } static now() { return realDate.parse(at); } };
    const log = console.log; console.log = () => {};
    process.chdir(dir);
    try { await import(`${DUE}?k=${++runN}`); } finally { process.chdir(REPO); console.log = log; globalThis.Date = realDate; [process.argv, process.env.GITHUB_EVENT_NAME, process.env.GITHUB_OUTPUT] = saved; if (saved[1] === undefined) delete process.env.GITHUB_EVENT_NAME; if (saved[2] === undefined) delete process.env.GITHUB_OUTPUT; }
    return fs.readFileSync(outFile, "utf8");
  };
  ok((await check("reel", "schedule", "2026-11-18T11:10:00Z")).includes("go=false"), "social-due: Reel already handed over -> later runs stop");
  ok((await check("facebook", "schedule", "2026-11-18T11:20:00Z")).includes("go=true"), "social-due: a failed Facebook Reel is tried again");
  ok((await check("reel", "workflow_dispatch", "2026-11-18T11:10:00Z")).includes("go=true"), "social-due: manual runs always go");
}

delete process.env.SOCIAL_NOW;
console.log(`social slot test: ${checks - fails.length}/${checks} checks passed`);
if (fails.length) process.exitCode = 1;
