// Publishes the day's Reel to Instagram and the Facebook Page, with TikTok behind a flag.
// Idempotent by (platform, route, date, template): a committed log is the source of truth, so a rerun
// never posts twice. Dry-run renders and logs but calls no publishing API. If the Reel fails, it posts
// the 4:5 image instead and says so in the log.
// Posting time (owner, 23 Dec 2026): every post goes out at 19:30 Nairobi (config.socialPostAtUtc,
// see scripts/social-slot.mjs). This script runs hours earlier and prepares: the Facebook Reel is
// uploaded and scheduled with Meta for 19:30, the Instagram container is made and handed to the
// Worker, which publishes it at 19:30:00. A run that is too late for that posts straight away.
// Links (owner's rule, 12 Dec 2026): every post and every first comment carries the site link.
// Facebook: the link is in the caption (schedule.fbLinkInComment false) and again in the first
// comment. Instagram: the link is written in the caption and the first comment too (Instagram
// doesn't make it tappable there, so the text also says "tap the link in bio"). A comment that fails is logged and never stops the
// run; a rerun retries only the comment. The Graph API cannot pin a comment.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { mode, slotTime, nairobiClock, now as clockNow, sleepUntil, queueToWorker, syncFromWorker, FB_LEAD_MS, QUEUE_LEAD_MS, MAX_WAIT_MS } from "./social-slot.mjs";

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const plan = read("data/social/plan.json");
const schedule = plan.schedule || read("data/social/schedule.json");
// Facebook runs on its own (22 Dec 2026, owner: "separate what is sent on Facebook from the other
// sites"). PUBLISH_PLATFORM=facebook: the Facebook Reel workflow, Facebook only, from its own render in
// data/social/reels/<date>/facebook/. PUBLISH_PLATFORM=others: Instagram and TikTok only. Unset: "others"
// when schedule.fbSeparateRun is true, else everything (the old single run).
const ONLY = process.env.PUBLISH_PLATFORM || (schedule.fbSeparateRun === true ? "others" : "all");
const FB_HERE = ONLY === "facebook" || ONLY === "all";
const OTHERS_HERE = ONLY !== "facebook";
const dir = ONLY === "facebook" ? `data/social/reels/${plan.date}/facebook` : `data/social/reels/${plan.date}`;
const manifest = read(`${dir}/manifest.json`);
const logPath = "data/social/log.json";
let log = { attempts: [] };
try { log = read(logPath); } catch {}
const DRY = process.env.DRY_RUN === "1" || process.argv.includes("--dry-run");
const version = process.env.FB_GRAPH_VERSION || "v22.0";
const pageId = process.env.FB_PAGE_ID;
const token = process.env.FB_PAGE_TOKEN;
// Instagram's API accepts a library song name but doesn't attach the music, so Instagram also gets
// the version with the music bed when it was rendered and uploaded (reel-music.mp4 next to reel.mp4).
const reelUrl = (() => {
  const u = process.env.REEL_URL || "";
  return u && fs.existsSync(`${dir}/reel-music.mp4`) ? u.replace(/reel\.mp4$/, "reel-music.mp4") : u;
})();
const coverUrl = process.env.COVER_URL || "";
const imageUrl = process.env.IMAGE_URL || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const links = manifest.links || (plan.reel && plan.reel.links) || {};
const comments = manifest.comments || (plan.reel && plan.reel.comments) || {};
const COMMENT_RETRY_MS = process.env.COMMENT_RETRY_MS != null ? Number(process.env.COMMENT_RETRY_MS) : 20000;
// Safety net for an old manifest: never send a URL in Facebook or Instagram post text.
const URL_RE = /https?:\/\/\S+/g;
const noLinks = (text, platform) => String(text || "").replace(URL_RE, platform === "facebook" ? "link in the first comment 👇" : "link in bio 🔗");
// The first comment needs pages_manage_engagement, which the Meta app doesn't have yet, so by
// default the Facebook link goes in the caption itself. Set schedule.fbLinkInComment to true once
// that permission is approved to move it back to the first comment.
const fbText = (t) => schedule.fbLinkInComment === true
  ? noLinks(t, "facebook")
  : ensureFbLink(String(t || "").replace("link in the first comment 👇", links.facebook || "https://sendfair.africa/").replace(/Compare your own amount: (https?:\/\/\S+)/, "Compare your own amount 👉 $1"));
// Instagram (12 Dec 2026, owner: every post must carry the link): the link is written out in the
// caption. Instagram doesn't make caption links tappable, so it also points to the link in the bio.
const IG_BIO = "link in bio 🔗";
const igText = (t, url = links.instagram || "https://sendfair.africa/") => {
  const s = String(t || "");
  if (/https?:\/\//.test(s)) return s;
  return s.includes(IG_BIO) ? s.replace(IG_BIO, `${url} (tap the ${IG_BIO})`) : `${s}\n\n🔗 ${url}`;
};
// Safety net: a Facebook caption without any link gets one (owner's rule, 12 Dec 2026).
const ensureFbLink = (t) => (schedule.fbLinkInComment === true || /https?:\/\//.test(t) ? t : `${t}\n\n👉 ${links.facebook || "https://sendfair.africa/"}`);

// REPOST=1 (manual "repost" run): post today's Reel again as a new version, e.g. after a design change.
const idem = (platform) => createHash("sha256").update(`${platform}|${plan.route}|${plan.date}|${plan.template}${process.env.REPOST === "1" ? "|repost|" + (process.env.REPOST_TAG || "") : ""}`).digest("hex").slice(0, 16);
// "queued" (Instagram, handed to the Worker for 19:30) and "scheduled" (Facebook, with Meta for 19:30)
// count as done too, so a later run never prepares the same post again.
const DONE = new Set(["posted", "queued", "scheduled"]);
const posted = (k) => (log.attempts || []).some((a) => a.idem === k && DONE.has(a.status));
function record(a) {
  log.attempts = log.attempts || [];
  log.attempts.push({ at: new Date().toISOString(), date: plan.date, template: plan.template, route: plan.route, ...a });
  fs.writeFileSync(logPath, JSON.stringify(log, null, 1) + "\n");
  console.log(`[${a.platform}] ${a.type}: ${a.status}${a.error ? " — " + a.error : ""}`);
}

async function resolvePageToken() {
  if (!token) return null;
  try {
    const data = await fetch(`https://graph.facebook.com/${version}/me/accounts?access_token=${token}`).then((r) => r.json());
    const page = (data.data || []).find((p) => String(p.id) === String(pageId));
    if (page && page.access_token) return page.access_token;
  } catch (e) { console.error("page token lookup:", e.message); }
  return token;
}
async function resolveIgId(pt) {
  try {
    const data = await fetch(`https://graph.facebook.com/${version}/${pageId}?fields=instagram_business_account&access_token=${pt}`).then((r) => r.json());
    return (data.instagram_business_account && data.instagram_business_account.id) || process.env.IG_USER_ID || null;
  } catch { return process.env.IG_USER_ID || null; }
}

// m (scripts/social-slot.mjs): "schedule" = Meta publishes it at 19:30 Nairobi; "wait" = upload now,
// publish at 19:30 from this run; "now" = publish at once (a late run).
async function fbReel(pt, description, m = "now") {
  const start = await fetch(`https://graph.facebook.com/${version}/${pageId}/video_reels`, { method: "POST", body: new URLSearchParams({ upload_phase: "start", access_token: pt }) }).then((r) => r.json());
  if (!start.video_id || !start.upload_url) throw new Error(JSON.stringify(start.error || start));
  // Facebook gets the version with music when there is one (it can't add library music via the API).
  // reel-fb.mp4 (22 Dec 2026): the version that opens with the owner's clip from assets/fb-opener.
  const buf = fs.readFileSync(fs.existsSync(`${dir}/reel-fb.mp4`) ? `${dir}/reel-fb.mp4` : fs.existsSync(`${dir}/reel-music.mp4`) ? `${dir}/reel-music.mp4` : `${dir}/reel.mp4`);
  const up = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${pt}`, offset: "0", file_size: String(buf.length), "Content-Type": "application/octet-stream" }, body: buf });
  if (!up.ok) throw new Error("upload " + up.status + " " + (await up.text()).slice(0, 200));
  const slot = slotTime(plan.date);
  if (m === "wait") { console.log(`[facebook] waiting until ${nairobiClock(slot)} Nairobi`); await sleepUntil(slot); }
  const finish = { upload_phase: "finish", video_id: start.video_id, video_state: "PUBLISHED", description, access_token: pt };
  if (m === "schedule") Object.assign(finish, { video_state: "SCHEDULED", scheduled_publish_time: String(Math.floor(slot / 1000)) });
  const fin = await fetch(`https://graph.facebook.com/${version}/${pageId}/video_reels`, { method: "POST", body: new URLSearchParams(finish) }).then((r) => r.json());
  if (fin.error || fin.success === false) throw new Error(JSON.stringify(fin));
  await fbCaptions(start.video_id, pt);
  return start.video_id;
}
// Closed captions (Facebook can't auto-caption reels with no speech). Never fails the post.
async function fbCaptions(videoId, pt) {
  // With the owner's opener the captions start later (captions-fb.en_US.srt, shifted to match).
  const file = fs.existsSync(`${dir}/reel-fb.mp4`) && fs.existsSync(`${dir}/captions-fb.en_US.srt`) ? `${dir}/captions-fb.en_US.srt` : `${dir}/captions.en_US.srt`;
  if (!fs.existsSync(file)) return;
  for (let i = 0; i < 6; i++) {
    try {
      const form = new FormData();
      form.append("captions_file", new Blob([fs.readFileSync(file)], { type: "application/octet-stream" }), "captions.en_US.srt");
      form.append("default_locale", "en_US");
      form.append("access_token", pt);
      const r = await fetch(`https://graph.facebook.com/${version}/${videoId}/captions`, { method: "POST", body: form }).then((x) => x.json());
      if (r.success || r.id) { console.log("[facebook] captions: added"); return; }
      console.log("[facebook] captions:", JSON.stringify(r.error || r).slice(0, 200));
    } catch (e) { console.log("[facebook] captions failed:", e.message); }
    await sleep(20000); // the video may still be processing
  }
}
// Music from Instagram's own library (Instagram Audio API, Facebook Login). Tries the configured
// searches, then trending; skips very short clips and tracks used in the last 14 posts; picks one
// per day deterministically. Any failure returns null and the reel posts without music.
async function pickIgAudio(igId, pt) {
  if (schedule.igMusic === false) return null;
  const genres = schedule.igAudioQueries && schedule.igAudioQueries.length ? schedule.igAudioQueries : ["afrobeats", "amapiano", "afropop", "highlife"];
  const recent = new Set((log.attempts || []).filter((a) => a.audioId).slice(-14).map((a) => a.audioId));
  const day = parseInt(createHash("sha256").update(plan.date).digest("hex").slice(0, 8), 16);
  const rot = (xs) => xs.map((_, i) => xs[(day + i) % xs.length]);
  // Owner's rule (9 Dec 2026): real artists' songs from Instagram's licensed library, matching the
  // Reel's country (schedule.igAudioArtists[country]); only a result by that artist counts. Then the
  // country's genres, then trending. (A Business account sees a smaller library than a Creator one.)
  const cid = countryId();
  const artists = rot(((schedule.igAudioArtists || {})[cid]) || []);
  const queries = [...artists.map((a) => ({ q: a, artist: a })), ...rot(genres).map((q) => ({ q })), { q: "" }];
  const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  for (const { q: query, artist } of queries) {
    for (const tk of [token, pt]) {
      try {
        const u = `https://graph.facebook.com/${version}/ig_audio?audio_type=music&user_id=${igId}${query ? "&search_query=" + encodeURIComponent(query) : ""}&access_token=${encodeURIComponent(tk)}`;
        const data = await fetch(u).then((r) => r.json());
        if (data.error) { console.log(`[instagram] audio search "${query || "trending"}": ${data.error.message}`); continue; }
        const list = (data.audio || data.data || []).filter((a) => a.audio_id && (a.duration_in_ms || 30000) >= 15000 && !recent.has(String(a.audio_id)) && (!artist || norm(a.display_artist).includes(norm(artist))));
        if (list.length) { const a = list[day % Math.min(list.length, 5)]; return { id: String(a.audio_id), title: a.title || "", artist: a.display_artist || "", query: query || "trending" }; }
        console.log(`[instagram] audio search "${query || "trending"}": nothing usable`);
        break;
      } catch (e) { console.log("[instagram] audio search failed:", e.message); }
    }
  }
  return null;
}
function countryId() {
  try {
    const recv = new Set(read("data/corridors.json").receivers.map((r) => r.id));
    return String(plan.route || "").split("-").find((x) => recv.has(x)) || "";
  } catch { return ""; }
}
// Trial Reels (trial_params, Reels only): shown to non-followers first. SS_PERFORMANCE shares the Reel
// with followers automatically if it performs well; MANUAL waits for you in the app. If Instagram
// refuses trial_params (for example an account not eligible yet), the Reel posts as a normal Reel.
const trialParams = () => schedule.igTrialReels ? JSON.stringify({ graduation_strategy: schedule.igTrialGraduation || "SS_PERFORMANCE" }) : null;
let igTrialUsed = false;
async function igContainer(igId, pt, caption, audio) {
  const make = (trial) => {
    const body = { media_type: "REELS", video_url: reelUrl, caption, cover_url: coverUrl, share_to_feed: "true", access_token: pt };
    // With a library song, post the music-free reel.mp4 and play only the song (our bed would clash).
    if (audio) { body.video_url = reelUrl.replace(/reel-music\.mp4$/, "reel.mp4"); body.audio_configuration = JSON.stringify({ audio_id: audio.id, audio_volume: 100, video_volume: 0 }); }
    if (trial) body.trial_params = trial;
    return fetch(`https://graph.facebook.com/${version}/${igId}/media`, { method: "POST", body: new URLSearchParams(body) }).then((r) => r.json());
  };
  const trial = trialParams();
  if (trial) {
    const c = await make(trial);
    if (c.id) { igTrialUsed = true; return c; }
    console.log("[instagram] trial Reel refused, posting as a normal Reel:", JSON.stringify(c.error || c).slice(0, 200));
  }
  igTrialUsed = false;
  return make(null);
}
let igAudioUsed = null;
// Makes and processes the Reel container (with library music when there is a match) and returns its
// id; igRelease publishes it at the posting time.
async function igReelContainer(igId, pt, caption) {
  const audio = await pickIgAudio(igId, pt);
  let c = await igContainer(igId, pt, caption, audio);
  if (!c.id && audio) { console.log("[instagram] reel with music refused, posting without:", JSON.stringify(c.error || c).slice(0, 200)); c = await igContainer(igId, pt, caption, null); }
  else if (audio) { igAudioUsed = audio; console.log(`[instagram] music: ${audio.title} — ${audio.artist} (${audio.query})`); }
  if (!c.id) throw new Error(JSON.stringify(c.error || c));
  const wait = async (id) => {
    for (let i = 0; i < 36; i++) {
      const st = await fetch(`https://graph.facebook.com/${version}/${id}?fields=status_code,status&access_token=${pt}`).then((r) => r.json());
      if (st.status_code === "FINISHED") return null;
      if (st.status_code === "ERROR") return st;
      await sleep(5000);
    }
    return null;
  };
  let err = await wait(c.id);
  if (err && igAudioUsed) {
    // Processing with music failed: post the same reel without music rather than falling back to the image.
    console.log("[instagram] processing with music failed, retrying without:", JSON.stringify(err).slice(0, 200));
    igAudioUsed = null;
    c = await igContainer(igId, pt, caption, null);
    if (!c.id) throw new Error(JSON.stringify(c.error || c));
    err = await wait(c.id);
  }
  if (err) throw new Error(JSON.stringify(err));
  return c.id;
}
async function igPublish(igId, pt, creationId) {
  const pub = await fetch(`https://graph.facebook.com/${version}/${igId}/media_publish`, { method: "POST", body: new URLSearchParams({ creation_id: creationId, access_token: pt }) }).then((r) => r.json());
  if (!pub.id) throw new Error(JSON.stringify(pub.error || pub));
  return pub.id;
}
// Publishes a ready Instagram container at 19:30 Nairobi: hands it to the Worker when there is time
// (logged "queued"; the Worker publishes it and adds the first comment), else waits in this run and
// publishes on the minute, else (a late run) publishes now. Returns the media id, or null when queued.
async function igRelease(igId, pt, { creationId, type, idemKey, key, extra = {} }) {
  const slot = slotTime(plan.date);
  let m = mode(plan.date, QUEUE_LEAD_MS); // after processing, which can take minutes
  if (m === "schedule") {
    const q = await queueToWorker({ date: plan.date, pageId, token: pt, items: [{ key, platform: "instagram", action: "publish", igUserId: igId, creationId, comment: comments.instagram || "" }] });
    if (q.ok) {
      record({ platform: "instagram", type, status: "queued", idem: idemKey, slotKey: key, containerId: creationId, scheduledFor: new Date(slot).toISOString(), ...extra });
      console.log(`[instagram] ${type} ready; the site publishes it at ${nairobiClock(slot)} Nairobi.`);
      return null;
    }
    if (slot - clockNow() > MAX_WAIT_MS) throw new Error(`${q.error}; too early to wait in this run, the next run tries again`);
    console.log(`[instagram] ${q.error}; waiting here instead.`);
    m = "wait";
  }
  if (m === "wait") { console.log(`[instagram] waiting until ${nairobiClock(slot)} Nairobi`); await sleepUntil(slot); }
  const id = await igPublish(igId, pt, creationId);
  record({ platform: "instagram", type, status: "posted", postId: id, idem: idemKey, ...extra });
  return id;
}
async function igImageContainer(igId, pt, caption, url = imageUrl) {
  const c = await fetch(`https://graph.facebook.com/${version}/${igId}/media`, { method: "POST", body: new URLSearchParams({ image_url: url, caption, access_token: pt }) }).then((r) => r.json());
  if (!c.id) throw new Error(JSON.stringify(c.error || c));
  await sleep(5000);
  return c.id;
}
const igImage = async (igId, pt, caption, idemKey, key, extra = {}, url = imageUrl) => igRelease(igId, pt, { creationId: await igImageContainer(igId, pt, caption, url), type: "image", idemKey, key, extra });
// Facebook photo: scheduled with Meta for 19:30 Nairobi when there is time (logged "scheduled").
async function fbImage(pt, message, url = imageUrl) {
  const m = mode(plan.date, FB_LEAD_MS);
  const slot = slotTime(plan.date);
  if (m === "wait") await sleepUntil(slot);
  const body = { url, message, access_token: pt };
  if (m === "schedule") Object.assign(body, { published: "false", scheduled_publish_time: String(Math.floor(slot / 1000)) });
  const res = await fetch(`https://graph.facebook.com/${version}/${pageId}/photos`, { method: "POST", body: new URLSearchParams(body) });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(JSON.stringify(data.error || data));
  return { id: data.id || data.post_id, status: m === "schedule" ? "scheduled" : "posted" };
}

// Instagram carousel (feed post, 2–10 slides): one child container per slide with is_carousel_item,
// then a CAROUSEL parent that lists the children, then publish. Counts as one post toward the 50/day limit.
async function waitFinished(id, pt) {
  for (let i = 0; i < 36; i++) {
    const st = await fetch(`https://graph.facebook.com/${version}/${id}?fields=status_code,status&access_token=${pt}`).then((r) => r.json());
    if (st.status_code === "FINISHED") return;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(JSON.stringify(st));
    await sleep(5000);
  }
  throw new Error("container not finished: " + id);
}
async function igCarouselContainer(igId, pt, caption, urls) {
  if (urls.length < 2 || urls.length > 10) throw new Error(`carousel needs 2–10 slides, got ${urls.length}`);
  const children = [];
  for (const url of urls) {
    const c = await fetch(`https://graph.facebook.com/${version}/${igId}/media`, { method: "POST", body: new URLSearchParams({ image_url: url, is_carousel_item: "true", access_token: pt }) }).then((r) => r.json());
    if (!c.id) throw new Error(JSON.stringify(c.error || c));
    children.push(c.id);
  }
  for (const id of children) await waitFinished(id, pt);
  const parent = await fetch(`https://graph.facebook.com/${version}/${igId}/media`, { method: "POST", body: new URLSearchParams({ media_type: "CAROUSEL", children: children.join(","), caption, access_token: pt }) }).then((r) => r.json());
  if (!parent.id) throw new Error(JSON.stringify(parent.error || parent));
  await waitFinished(parent.id, pt);
  return parent.id;
}
// Carousel days: slides go to Instagram as a carousel and to Facebook as the cover photo. The Reel is
// not posted to Instagram or Facebook on those days (the mix is set in schedule.json).
const carouselUrls = () => (manifest.carousel && manifest.carousel.slides ? manifest.carousel.slides.map((f) => `${process.env.R2_PUBLIC_BASE}/social/${plan.date}/${f}`) : []);
async function postCarouselDay(igId, pt) {
  const kIg = idem("instagram-carousel");
  const urls = carouselUrls();
  if (posted(kIg)) console.log("[instagram] carousel already posted today; skipping.");
  else if (igId) {
    try {
      if (!process.env.R2_PUBLIC_BASE) throw new Error("no public R2_PUBLIC_BASE");
      const cid = await igCarouselContainer(igId, pt, igText(plan.carousel.captions.instagram), urls);
      await igRelease(igId, pt, { creationId: cid, type: "carousel", idemKey: kIg, key: "instagram-carousel", extra: { slides: urls.length, link: links.instagram || "" } });
    } catch (e) {
      record({ platform: "instagram", type: "carousel", status: "failed", idem: kIg, error: String(e.message || e).slice(0, 300) });
      // Fallback: the cover slide as a single image, recorded as such.
      if (urls[0]) { try { await igImage(igId, pt, igText(plan.carousel.captions.instagram), idem("instagram-carousel-cover"), "instagram-carousel-cover", { fallback: true }, urls[0]); } catch (e2) { record({ platform: "instagram", type: "image", status: "failed", idem: idem("instagram-carousel-cover"), fallback: true, error: String(e2.message || e2).slice(0, 300) }); } }
    }
  } else record({ platform: "instagram", type: "carousel", status: "skipped", idem: kIg, error: "no Instagram Business account" });
}
async function postCarouselFb(pt) {
  const kFb = idem("facebook-carousel");
  if (posted(kFb)) { console.log("[facebook] carousel cover already posted today; skipping."); return; }
  try {
    if (!urls0()) throw new Error("no public R2_PUBLIC_BASE");
    const r = await fbImage(pt, fbText(plan.carousel.captions.facebook), urls0());
    record({ platform: "facebook", type: "carousel", status: r.status, postId: r.id, idem: kFb, note: "cover slide as a photo", ...(r.status === "scheduled" ? { slotKey: "facebook-carousel", scheduledFor: new Date(slotTime(plan.date)).toISOString() } : {}) });
    if (r.status === "scheduled") await fbAfterSlot(pt, "facebook-carousel", r.id);
  } catch (e) { record({ platform: "facebook", type: "carousel", status: "failed", idem: kFb, error: String(e.message || e).slice(0, 300) }); }
}
const urls0 = () => carouselUrls()[0] || "";

// First comment under each of today's posts on a platform (Reel, carousel, or an image, including
// a fallback). Keyed by the post, so a rerun comments only where today's comment is still missing.
// Facebook: POST /{video-or-photo-id}/comments with the Page token (needs pages_manage_engagement).
// Instagram: POST /{ig-media-id}/comments (needs instagram_manage_comments).
async function graphComment(objectId, pt, message) {
  const res = await fetch(`https://graph.facebook.com/${version}/${objectId}/comments`, { method: "POST", body: new URLSearchParams({ message, access_token: pt }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.id) throw new Error(JSON.stringify(data.error || data).slice(0, 300));
  return data.id;
}
const commentIdem = (a) => createHash("sha256").update(`comment|${a.platform}|${a.idem}|${a.postId}`).digest("hex").slice(0, 16);
async function firstComments(platform, pt) {
  const message = comments[platform];
  if (!message) return;
  const targets = (log.attempts || []).filter((a) => a.date === plan.date && a.platform === platform && a.status === "posted" && ["reel", "carousel", "image"].includes(a.type) && a.postId);
  for (const a of targets) {
    const k = commentIdem(a);
    if (posted(k)) continue;
    let lastErr = null;
    // A Reel can still be processing just after it publishes; try a few times before giving up.
    for (let i = 0; i < 3; i++) {
      try {
        const id = await graphComment(a.postId, pt, message);
        record({ platform, type: "comment", status: "posted", postId: id, on: a.postId, onType: a.type, idem: k, link: links[platform] || "" });
        lastErr = null;
        break;
      } catch (e) { lastErr = e; if (i < 2) await sleep(COMMENT_RETRY_MS); }
    }
    if (lastErr) record({ platform, type: "comment", status: "failed", on: a.postId, onType: a.type, idem: k, error: String(lastErr.message || lastErr).slice(0, 300) });
  }
}

async function tiktok() {
  const file = fs.existsSync(`${dir}/reel-music.mp4`) ? `${dir}/reel-music.mp4` : `${dir}/reel.mp4`;
  if (!schedule.tiktok || !process.env.TIKTOK_ACCESS_TOKEN) return { status: "manual", note: "TikTok flag off or no token; files saved in data/social/tiktok/" };
  // TikTok has no scheduling; the site (Worker) posts TikTok at 19:30 Nairobi. Only a late run posts here.
  if (mode(plan.date, 0) !== "now") return { status: "manual", note: "before 19:30 Nairobi; the site posts TikTok at 19:30" };
  if (!fs.existsSync(file)) return { status: "skipped", note: "no MP4" };
  const size = fs.statSync(file).size;
  const init = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TIKTOK_ACCESS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ post_info: { title: manifest.captions.tiktok, privacy_level: "PUBLIC_TO_EVERYONE", disable_comment: false }, source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: size, total_chunk_count: 1 } })
  }).then((r) => r.json());
  if (!init.data || !init.data.upload_url) return { status: "failed", error: JSON.stringify(init.error || init) };
  const up = await fetch(init.data.upload_url, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Range": `bytes 0-${size - 1}/${size}` }, body: fs.readFileSync(file) });
  if (!up.ok) return { status: "failed", error: "upload " + up.status };
  return { status: "posted", postId: init.data.publish_id };
}

async function main() {
  const kIg = idem("instagram"), kFb = idem("facebook");
  const reelCaption = { ...manifest.captions, instagram: igText(manifest.captions.instagram), facebook: fbText(manifest.captions.facebook) };

  if (DRY && ONLY === "facebook") {
    record({ platform: "facebook", type: "reel", status: "dry-run", idem: kFb, link: links.facebook || "" });
    if (comments.facebook) record({ platform: "facebook", type: "comment", status: "dry-run", idem: idem("facebook-comment"), message: comments.facebook });
    return;
  }
  if (DRY) {
    if (plan.carousel) {
      record({ platform: "instagram", type: "carousel", status: "dry-run", idem: idem("instagram-carousel"), slides: ((manifest.carousel || {}).slides || []).length });
      if (!FB_HERE) {}
      else if (schedule.fbReelOnCarouselDays !== false) record({ platform: "facebook", type: "reel", status: "dry-run", idem: kFb, link: links.facebook || "" });
      else record({ platform: "facebook", type: "carousel", status: "dry-run", idem: idem("facebook-carousel"), note: "cover slide as a photo" });
    } else {
      record({ platform: "instagram", type: "reel", status: "dry-run", idem: kIg, trial: !!trialParams(), link: links.instagram || "" });
      if (FB_HERE) record({ platform: "facebook", type: "reel", status: "dry-run", idem: kFb, link: links.facebook || "" });
    }
    if (comments.instagram) record({ platform: "instagram", type: "comment", status: "dry-run", idem: idem("instagram-comment"), message: comments.instagram });
    if (comments.facebook && FB_HERE) record({ platform: "facebook", type: "comment", status: "dry-run", idem: idem("facebook-comment"), message: comments.facebook });
    record({ platform: "tiktok", type: "reel", status: "dry-run", idem: idem("tiktok") });
    if (plan.image) record({ platform: "instagram", type: "image", status: "dry-run", idem: idem("instagram-image") });
    return;
  }

  if (!pageId || !token) { console.log("FB_PAGE_ID / FB_PAGE_TOKEN not set; not publishing."); return; }
  const pt = await resolvePageToken();
  const igId = await resolveIgId(pt);
  // Bring in what the Worker published at 19:30 on earlier days (post ids for the weekly report).
  // The Daily Reel run syncs the Reel-day posts on every platform (the Facebook run, which can overlap
  // it, syncs nothing; carousels are synced by the Service carousel run).
  if (ONLY !== "facebook") { try { const n = await syncFromWorker(log, (a) => record(a), { pageId, token: pt, only: (a) => !String(a.template || "").startsWith("carousel-") }); if (n) console.log(`Synced ${n} posts the site published at 19:30.`); } catch (e) { console.log("sync:", e.message); } }
  // Idempotency is per platform: a rerun after a partial failure posts only what is still missing.
  const doneIg = posted(kIg), doneFb = posted(kFb);
  if (doneIg && doneFb) { console.log("Already posted today on Instagram and Facebook (idempotency); skipping."); }
  if (OTHERS_HERE && (!reelUrl || !coverUrl)) { console.error("REEL_URL / COVER_URL are not set; the APIs need a public URL. Falling back."); }

  if (OTHERS_HERE) await postOthers(igId, pt, kIg, reelCaption);
  if (FB_HERE && process.env.FORCE_REEL !== "1") await postFacebook(pt, kFb, doneFb, reelCaption);
  else if (!FB_HERE) console.log(`[facebook] posted by the separate Facebook Reel run (PUBLISH_PLATFORM=${ONLY}); skipping here.`);
  if (OTHERS_HERE && process.env.FORCE_REEL !== "1") await postTiktok();
}

async function postOthers(igId, pt, kIg, reelCaption) {
  const doneIg = posted(kIg);
  // Instagram Reel (not on carousel days, which post the carousel instead)
  if (plan.carousel) await postCarouselDay(igId, pt);
  else if (doneIg) console.log("[instagram] reel already posted today; skipping.");
  else if (igId) {
    try {
      if (!reelUrl) throw new Error("no public REEL_URL");
      const cid = await igReelContainer(igId, pt, reelCaption.instagram);
      await igRelease(igId, pt, { creationId: cid, type: "reel", idemKey: kIg, key: "instagram-reel", extra: { trial: igTrialUsed, link: links.instagram || "", ...(igAudioUsed ? { audioId: igAudioUsed.id, audio: `${igAudioUsed.title} — ${igAudioUsed.artist}` } : {}) } });
    } catch (e) {
      record({ platform: "instagram", type: "reel", status: "failed", idem: kIg, error: String(e.message || e).slice(0, 300) });
      if (imageUrl) { try { await igImage(igId, pt, reelCaption.instagram, idem("instagram-image"), "instagram-image", { fallback: true }); } catch (e2) { record({ platform: "instagram", type: "image", status: "failed", idem: idem("instagram-image"), fallback: true, error: String(e2.message || e2).slice(0, 300) }); } }
    }
  } else { record({ platform: "instagram", type: "reel", status: "skipped", idem: kIg, error: "no Instagram Business account" }); }
  await firstComments("instagram", pt).catch((e) => console.log("[instagram] comments:", e.message));
  // FORCE_REEL=1 is a manual Instagram-only test: no Facebook, image or TikTok posts.
  if (process.env.FORCE_REEL === "1") { console.log("FORCE_REEL: Instagram Reel only; skipping Facebook, image and TikTok."); return; }
  // Optional image post on Instagram on the configured weekdays.
  if (plan.image && imageUrl && igId && !posted(idem("instagram-image"))) {
    try { await igImage(igId, pt, reelCaption.instagram, idem("instagram-image"), "instagram-image"); } catch (e) { record({ platform: "instagram", type: "image", status: "failed", idem: idem("instagram-image"), error: String(e.message || e).slice(0, 300) }); }
  }
}

async function postFacebook(pt, kFb, doneFb, reelCaption) {

  // Facebook Page Reel, every day. Reels reach far beyond followers on Facebook; a still photo does not.
  // On carousel days Instagram gets the carousel and Facebook still gets the Reel, unless
  // schedule.fbReelOnCarouselDays is false (then Facebook gets the cover slide as before).
  const fbReelToday = !plan.carousel || schedule.fbReelOnCarouselDays !== false;
  // schedule.fbHandPostDates: dates when the owner posts the Facebook Reel by hand from the Facebook
  // app (to add a licensed song from Facebook's own music library, which the API cannot attach).
  const fbByHand = (schedule.fbHandPostDates || []).includes(plan.date);
  if (fbByHand && fbReelToday && !doneFb) { console.log("[facebook] owner posts today's Reel by hand (fbHandPostDates); skipping."); record({ platform: "facebook", type: "reel", status: "manual", idem: kFb + "-manual", note: "owner posts by hand with Facebook library music" }); }
  else if (!fbReelToday) await postCarouselFb(pt);
  else if (doneFb) console.log("[facebook] reel already posted today; skipping.");
  else try {
    // Facebook uploads the file itself; only the old combined run insisted on the public URL.
    if (!reelUrl && ONLY !== "facebook") throw new Error("no public REEL_URL");
    const m = mode(plan.date, FB_LEAD_MS);
    const id = await fbReel(pt, reelCaption.facebook, m);
    if (m === "schedule") {
      record({ platform: "facebook", type: "reel", status: "scheduled", postId: id, idem: kFb, slotKey: "facebook-reel", scheduledFor: new Date(slotTime(plan.date)).toISOString(), link: links.facebook || "" });
      console.log(`[facebook] Reel scheduled with Facebook for ${nairobiClock(slotTime(plan.date))} Nairobi.`);
      await fbAfterSlot(pt, "facebook-reel", id);
    } else record({ platform: "facebook", type: "reel", status: "posted", postId: id, idem: kFb, link: links.facebook || "" });
  } catch (e) {
    record({ platform: "facebook", type: "reel", status: "failed", idem: kFb, error: String(e.message || e).slice(0, 300) });
    if (imageUrl) { try { const r = await fbImage(pt, reelCaption.facebook); record({ platform: "facebook", type: "image", status: r.status, postId: r.id, idem: idem("facebook-image"), fallback: true, ...(r.status === "scheduled" ? { slotKey: "facebook-image", scheduledFor: new Date(slotTime(plan.date)).toISOString() } : {}) }); if (r.status === "scheduled") await fbAfterSlot(pt, "facebook-image", r.id); } catch (e2) { record({ platform: "facebook", type: "image", status: "failed", idem: idem("facebook-image"), fallback: true, error: String(e2.message || e2).slice(0, 300) }); } }
  }

  // Optional image post on the configured weekdays (still within maxPerDay).
  if (plan.image && imageUrl && !posted(idem("facebook-image"))) {
    try { const r = await fbImage(pt, reelCaption.facebook); record({ platform: "facebook", type: "image", status: r.status, postId: r.id, idem: idem("facebook-image"), ...(r.status === "scheduled" ? { slotKey: "facebook-image", scheduledFor: new Date(slotTime(plan.date)).toISOString() } : {}) }); if (r.status === "scheduled") await fbAfterSlot(pt, "facebook-image", r.id); } catch (e) { record({ platform: "facebook", type: "image", status: "failed", idem: idem("facebook-image"), error: String(e.message || e).slice(0, 300) }); }
  }

  await firstComments("facebook", pt).catch((e) => console.log("[facebook] comments:", e.message));
}

// A post Facebook will publish at 19:30: its first comment can only go on once it is live, so the
// Worker adds it just after 19:30 (and records the post as live). If the Worker can't be reached and
// 19:30 is near enough, this run waits and adds the comment itself.
async function fbAfterSlot(pt, key, objectId) {
  const q = await queueToWorker({ date: plan.date, pageId, token: pt, items: [{ key, platform: "facebook", action: "comment", objectId, comment: comments.facebook || "" }] });
  if (q.ok) return;
  const after = slotTime(plan.date) + 90 * 1000;
  if (after - clockNow() > MAX_WAIT_MS) { console.log(`[facebook] ${q.error}; the first comment can't be added automatically today.`); return; }
  console.log(`[facebook] ${q.error}; waiting to add the first comment here.`);
  await sleepUntil(after);
  const a = (log.attempts || []).find((x) => x.slotKey === key && x.date === plan.date && x.status === "scheduled" && x.postId === objectId);
  if (a) record({ platform: "facebook", type: a.type, status: "posted", postId: objectId, idem: a.idem, link: a.link || "", note: "published by Facebook at the scheduled time" });
}

async function postTiktok() {
  // TikTok
  if (posted(idem("tiktok"))) console.log("[tiktok] already posted today; skipping.");
  else try {
    const t = await tiktok();
    record({ platform: "tiktok", type: "reel", status: t.status, postId: t.postId || "", idem: idem("tiktok"), error: t.error || "", note: t.note || "" });
  } catch (e) { record({ platform: "tiktok", type: "reel", status: "failed", idem: idem("tiktok"), error: String(e.message || e).slice(0, 300) }); }
}

await main();
