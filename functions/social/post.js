// Posts today's Reel to TikTok and YouTube Shorts from the Worker (cron or the admin "Post now" button).
// The video is streamed from the public R2 bucket straight into the upload request: the Worker never
// decodes or buffers it, so CPU time stays tiny (network waiting is not counted on the free plan).
import { accessToken, YOUTUBE_EXTRAS_SCOPE } from "./oauth.js";
import {
  nairobiDate, getPosted, putPosted, getSettings, getTokens, putTokens, putJSON, getJSON,
  cleanError, LABEL, PLATFORMS, MAX_AUTO_ATTEMPTS, STALE_MS
} from "./store.js";
import { slotTime } from "./slot.js";

// Every 20 minutes, 08:09–21:49 UTC (owner, 23 Dec 2026: every post at exactly 19:30 Nairobi =
// config.socialPostAtUtc 16:30 UTC). Before the slot the only job is to upload the YouTube Short
// with publishAt 16:30, so YouTube itself makes it public on the minute. The 16:29 tick waits to
// 16:30:00 (slot.js) and then posts Instagram, TikTok and anything YouTube still needs; the ticks
// after it retry what failed. TikTok has no scheduling, so it is only posted from 16:30.
export const SOCIAL_CRON = "9,29,49 8-21 * * *";
// Upload ahead with publishAt only when the slot is at least this far off.
const YT_LEAD_MS = 15 * 60 * 1000;
const TT = "https://open.tiktokapis.com";
const MAX_SINGLE_CHUNK = 64 * 1024 * 1024;
const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));

// Pass the R2 response body through with a fixed length so the upload carries Content-Length
// (TikTok and Google both need it). FixedLengthStream only exists on Cloudflare; tests pass the body as is.
function streamBody(res, size) {
  if (typeof FixedLengthStream === "function" && res.body) {
    const { readable, writable } = new FixedLengthStream(size);
    res.body.pipeTo(writable).catch(() => {});
    return readable;
  }
  return res.body;
}

async function readJson(res) {
  try { return await res.json(); } catch { return {}; }
}

async function fetchVideo(base, date, fetchImpl, dir = `social/${date}`, names = ["reel-music.mp4", "reel.mp4"]) {
  // Prefer the version with a music bed (YouTube and TikTok can't add library music via the API).
  let res = await fetchImpl(`${base}/${dir}/${names[0]}`);
  for (const n of names.slice(1)) { if (res.ok) break; res = await fetchImpl(`${base}/${dir}/${n}`); }
  if (!res.ok) throw new Error(`The Reel video for ${date} could not be downloaded (${res.status}).`);
  const size = Number(res.headers.get("content-length") || 0);
  if (!size) throw new Error("The Reel video has no size (Content-Length missing).");
  if (size > MAX_SINGLE_CHUNK) throw new Error(`The Reel is ${Math.round(size / 1048576)} MB; over the 64 MB single-upload limit.`);
  return { res, size };
}

const runes = (s, n) => Array.from(String(s || "")).slice(0, n).join("");

async function postTikTok(env, ctx) {
  const { token, manifest, base, date, fetchImpl, sleep, tiktokAudited } = ctx;
  const kv = env.SENDFAIR_KV;
  const api = async (path, body) => {
    const res = await fetchImpl(TT + path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(body) });
    const j = await readJson(res);
    const code = j.error && j.error.code;
    if (!res.ok || (code && code !== "ok")) {
      const msg = (j.error && j.error.message) || `HTTP ${res.status}`;
      const hint = code === "unaudited_client_can_only_post_to_private_accounts"
        ? " Until TikTok audits the app, the TikTok account itself must be set to Private (TikTok app → Settings and privacy → Privacy → Private account)."
        : "";
      throw new Error(`TikTok ${path.split("/").slice(-2, -1)[0]}: ${code || "error"} – ${msg}.${hint}`);
    }
    return j.data || {};
  };

  const creator = await api("/v2/post/publish/creator_info/query/", {});
  const options = Array.isArray(creator.privacy_level_options) ? creator.privacy_level_options : [];
  // Until TikTok audits the app, it only accepts SELF_ONLY ("only me") posts, even though
  // creator_info still lists PUBLIC_TO_EVERYONE. config.tiktokAudited switches to public posting.
  const privacy = tiktokAudited
    ? (options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : options[0])
    : (options.includes("SELF_ONLY") ? "SELF_ONLY" : options[options.length - 1]);
  if (!privacy) throw new Error("TikTok did not offer any privacy option for this account.");
  const audited = !!tiktokAudited;
  await putJSON(kv, "social:info:tiktok", { privacy, options, audited, username: creator.creator_username || "", at: Date.now() });
  if (creator.creator_nickname || creator.creator_username) {
    const tok = await getTokens(kv, "tiktok");
    const name = creator.creator_nickname || creator.creator_username;
    if (tok && tok.name !== name) { tok.name = name; await putTokens(kv, "tiktok", tok); }
  }

  const { res: video, size } = await fetchVideo(base, date, fetchImpl);
  const caption = typeof manifest.captions.tiktok === "string" ? manifest.captions.tiktok : (manifest.captions.tiktok && manifest.captions.tiktok.caption) || "";
  const init = await api("/v2/post/publish/video/init/", {
    post_info: {
      title: runes(caption, 2200), privacy_level: privacy,
      disable_comment: !!creator.comment_disabled, disable_duet: !!creator.duet_disabled, disable_stitch: !!creator.stitch_disabled,
      brand_content_toggle: false, brand_organic_toggle: false
    },
    // One chunk holding the whole file: allowed for any file up to 64 MB (and required under 5 MB).
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: size, total_chunk_count: 1 }
  });
  if (!init.publish_id || !init.upload_url) throw new Error("TikTok did not return an upload address.");
  const put = await fetchImpl(init.upload_url, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(size), "Content-Range": `bytes 0-${size - 1}/${size}` },
    body: streamBody(video, size)
  });
  if (put.status !== 201 && !put.ok) throw new Error(`TikTok rejected the video upload (HTTP ${put.status}).`);

  let status = "PROCESSING_UPLOAD", postId = "";
  for (let i = 0; i < 5; i++) {
    await sleep(i === 0 ? 3000 : 6000);
    const s = await api("/v2/post/publish/status/fetch/", { publish_id: init.publish_id });
    status = s.status || status;
    if (status === "FAILED") throw new Error(`TikTok could not publish the video: ${s.fail_reason || "unknown reason"}.`);
    if (status === "PUBLISH_COMPLETE") {
      postId = (s.publicaly_available_post_id || s.publicly_available_post_id || [])[0] || "";
      break;
    }
  }
  return {
    id: init.publish_id, postId: postId ? String(postId) : "", privacy, processing: status !== "PUBLISH_COMPLETE",
    note: audited ? "" : `Posted as ${privacy}: TikTok app not audited yet, so posts are private until TikTok approves your app.`
  };
}

const ytClean = (s, n) => Array.from(String(s || "").replace(/[<>]/g, "")).slice(0, n).join("");

async function postYouTube(env, ctx) {
  const { token, manifest, base, date, fetchImpl } = ctx;
  const kv = env.SENDFAIR_KV;
  const dir = ctx.dir || `social/${date}`;
  const cap = ctx.cap || manifest.captions.youtube || {};
  let title = ytClean(cap.title, 100).trim();
  if (!title) title = "Cheapest way to send money home today #Shorts";
  const tags = Array.isArray(cap.tags) ? cap.tags.slice(0, 15) : ["SendFair", "remittance", "send money", "Africa", "Shorts"];
  const { res: video, size } = await fetchVideo(base, date, fetchImpl, dir, ctx.videoNames);
  // French-speaking countries: a French title and description as a localization (YouTube shows it to
  // viewers whose language is French).
  const loc = cap.localizations && typeof cap.localizations === "object" ? Object.fromEntries(Object.entries(cap.localizations)
    .filter(([, v]) => v && v.title).map(([k, v]) => [k, { title: ytClean(v.title, 100).trim(), description: ytClean(v.description, 4900) }])) : null;
  const hasLoc = loc && Object.keys(loc).length > 0;
  const start = await fetchImpl(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status${hasLoc ? ",localizations" : ""}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(size) },
    body: JSON.stringify({
      snippet: { title, description: ytClean(cap.description, 4900), categoryId: "22", tags, defaultLanguage: cap.language || "en", defaultAudioLanguage: cap.language || "en" },
      // publishAt (owner, 23 Dec 2026): YouTube keeps it private and makes it public at 19:30 Nairobi.
      status: ctx.publishAt ? { privacyStatus: "private", publishAt: ctx.publishAt, selfDeclaredMadeForKids: false } : { privacyStatus: "public", selfDeclaredMadeForKids: false },
      ...(hasLoc ? { localizations: loc } : {})
    })
  });
  const location = start.headers.get("location");
  if (!start.ok || !location) {
    const j = await readJson(start);
    const e = j.error || {};
    const reason = (e.errors && e.errors[0] && e.errors[0].reason) || e.status || "";
    throw new Error(`YouTube refused to start the upload (HTTP ${start.status}${reason ? ", " + reason : ""}): ${e.message || "no details"}`);
  }
  const put = await fetchImpl(location, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Length": String(size) }, body: streamBody(video, size) });
  const j = await readJson(put);
  if (!put.ok || !j.id) throw new Error(`YouTube upload failed (HTTP ${put.status}): ${(j.error && j.error.message) || "no details"}`);
  const channel = j.snippet && j.snippet.channelTitle;
  if (channel) {
    const tok = await getTokens(kv, "youtube");
    if (tok && tok.name !== channel) { tok.name = channel; await putTokens(kv, "youtube", tok); }
  }
  const privacy = (j.status && j.status.privacyStatus) || "public";
  const scheduled = !!(ctx.publishAt && j.status && j.status.publishAt);
  // A comment can't go on a video that isn't public yet: it waits for the publish time (retried then).
  const extras = await youtubeExtras(env, { token, cap, base, date, fetchImpl, videoId: j.id, dir, only: scheduled ? EXTRA_STEPS.filter((x) => x !== "comment") : EXTRA_STEPS });
  if (scheduled && extras && !extras.skipped && cap.comment) extras.comment = "pending: after the publish time";
  return {
    id: j.id, url: cap.shorts === false ? `https://youtube.com/watch?v=${j.id}` : `https://youtube.com/shorts/${j.id}`, privacy: scheduled ? "scheduled" : privacy, ...(scheduled ? { publishAt: ctx.publishAt } : {}), extras,
    note: scheduled ? `Goes public at ${ctx.publishAt.slice(11, 16)} UTC.` : privacy === "public" ? "" : `YouTube set the video to ${privacy}. Unverified Google Cloud projects may only upload private videos until the project passes YouTube's API audit.`
  };
}

// After the upload: English captions (from the Reel's timeline), the Short added to its series and
// country playlists (created on first use), and a question comment to start the conversation.
// Each step is best effort and recorded; a step that fails is retried by the next cron run.
// Needs the youtube.force-ssl scope; connections made before it was added skip these steps.
const YT = "https://www.googleapis.com/youtube/v3";
const PLAYLISTS_KEY = "social:yt:playlists";
const EXTRA_STEPS = ["captions", "playlists", "comment", "thumbnail"];
async function ytCall(fetchImpl, token, url, body, method = "POST") {
  const res = await fetchImpl(url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: body ? JSON.stringify(body) : undefined });
  const j = await readJson(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(j.error && j.error.message) || "no details"}`);
  return j;
}
async function ytPlaylistId(kv, fetchImpl, token, name) {
  const map = (await getJSON(kv, PLAYLISTS_KEY)) || {};
  if (map[name]) return map[name];
  const desc = /^Sending money to /.test(name)
    ? `${name}: daily checks of which service gives the most, from the UK, US, Europe and beyond. Compare any amount at sendfair.africa`
    : /^Building in /.test(name)
      ? `${name}: what a house really costs, material prices and builder's quotes. Price your own build at sendfair.africa`
      : `SendFair's ${name} series: send money home for less, and know what it costs to build back home. sendfair.africa`;
  const j = await ytCall(fetchImpl, token, `${YT}/playlists?part=snippet,status`, { snippet: { title: name.slice(0, 150), description: desc, defaultLanguage: "en" }, status: { privacyStatus: "public" } });
  map[name] = j.id;
  await putJSON(kv, PLAYLISTS_KEY, map);
  return j.id;
}
export async function youtubeExtras(env, { token, cap, base, date, fetchImpl, videoId, dir = `social/${date}`, only = EXTRA_STEPS }) {
  const kv = env.SENDFAIR_KV;
  const tok = await getTokens(kv, "youtube");
  if (!tok || !String(tok.scope || "").includes(YOUTUBE_EXTRAS_SCOPE)) {
    return { skipped: "Reconnect YouTube on /admin/social to turn on captions, playlists and the question comment." };
  }
  const out = {};
  for (const step of only) {
    try {
      if (step === "captions") {
        const r = await fetchImpl(`${base}/${dir}/captions.en_US.srt`);
        if (!r.ok) { out.captions = "none"; continue; }
        const srt = await r.text();
        const b = "sfcap" + Date.now().toString(36);
        const meta = { snippet: { videoId, language: "en", name: "English", isDraft: false } };
        const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n${srt}\r\n--${b}--\r\n`;
        const res = await fetchImpl("https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${b}` }, body });
        const j = await readJson(res);
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(j.error && j.error.message) || "no details"}`);
        out.captions = "ok";
      } else if (step === "playlists") {
        const names = Array.isArray(cap.playlists) ? cap.playlists.slice(0, 3) : [];
        for (const name of names) {
          const playlistId = await ytPlaylistId(kv, fetchImpl, token, name);
          await ytCall(fetchImpl, token, `${YT}/playlistItems?part=snippet`, { snippet: { playlistId, resourceId: { kind: "youtube#video", videoId }, position: 0 } });
        }
        out.playlists = names.length ? "ok" : "none";
      } else if (step === "comment") {
        if (!cap.comment) { out.comment = "none"; continue; }
        await ytCall(fetchImpl, token, `${YT}/commentThreads?part=snippet`, { snippet: { videoId, topLevelComment: { snippet: { textOriginal: String(cap.comment).slice(0, 9000) } } } });
        out.comment = "ok";
      } else if (step === "thumbnail") {
        // Long videos only (Shorts can't take a custom thumbnail). Needs a phone-verified channel.
        if (!cap.thumbnail) continue;
        const img = await fetchImpl(`${base}/${dir}/${cap.thumbnail}`);
        if (!img.ok) { out.thumbnail = "none"; continue; }
        const buf = await img.arrayBuffer();
        const res = await fetchImpl(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png", "Content-Length": String(buf.byteLength) }, body: buf });
        const j = await readJson(res);
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(j.error && j.error.message) || "no details"}`);
        out.thumbnail = "ok";
      }
    } catch (e) {
      out[step] = "failed: " + cleanError(e);
    }
  }
  return out;
}
// Steps from an earlier run that failed (for example the comment, while YouTube was still processing).
// kind "youtube-weekly": the Sunday long video (its comment waits for the publish time too).
async function retryYouTubeExtras(env, { base, now, fetchImpl, kind = "youtube" }) {
  const kv = env.SENDFAIR_KV;
  const date = nairobiDate(now);
  const rec = await getPosted(kv, kind, date);
  if (!rec || rec.status !== "posted" || !rec.id || !rec.extras || rec.extras.skipped) return "";
  // A scheduled Short: its comment waits until a minute after it goes public.
  if (rec.publishAt && now < Date.parse(rec.publishAt) + 60 * 1000) return "";
  const failed = EXTRA_STEPS.filter((s) => /^(failed|pending)/.test(String(rec.extras[s] || "")));
  if (!failed.length || (rec.extraRetries || 0) >= 3) return "";
  let manifest;
  const dir = kind === "youtube-weekly" ? `social/weekly/${date}` : `social/${date}`;
  try { manifest = await (await fetchImpl(`${base}/${dir}/manifest.json?t=${now}`)).json(); } catch { return ""; }
  const token = await accessToken(kv, "youtube", { now, fetchImpl });
  if (!token) return "";
  const cap = kind === "youtube-weekly" ? manifest.youtube || {} : (manifest.captions && manifest.captions.youtube) || {};
  const again = await youtubeExtras(env, { token, cap, base, date, fetchImpl, videoId: rec.id, only: failed, dir });
  await putPosted(kv, kind, date, { ...rec, extras: { ...rec.extras, ...again }, extraRetries: (rec.extraRetries || 0) + 1 });
  return "extras retried: " + JSON.stringify(again);
}

// Runs one platform for today's Nairobi date. Returns {status, message}; status is one of
// posted | failed | skipped. Never throws.
export async function postPlatform(env, p, { manual = false, base, now = Date.now(), fetchImpl = fetch, sleep = sleepDefault, tiktokAudited = false, publishAt = "" } = {}) {
  const kv = env.SENDFAIR_KV;
  if (!kv) return { status: "skipped", message: "Storage (SENDFAIR_KV) is not connected." };
  if (!PLATFORMS.includes(p)) return { status: "skipped", message: "Unknown platform." };
  const date = nairobiDate(now);
  const rec = await getPosted(kv, p, date);
  if (rec && rec.status === "posted") return { status: "skipped", message: `Already posted to ${LABEL[p]} today (${date}).` };
  if (rec && rec.status === "in-progress") {
    if (now - rec.startedAt < STALE_MS) return { status: "skipped", message: `A ${LABEL[p]} upload for ${date} is already running.` };
    if (!manual) {
      // A run that died mid-upload may or may not have posted. Don't risk a duplicate: stop retrying automatically.
      await putPosted(kv, p, date, { ...rec, status: "failed", interrupted: true, error: "The upload was interrupted. Check the account; if the video is missing, press \"Post today's Reel now\".", failedAt: now });
      return { status: "skipped", message: "Previous upload was interrupted; not retrying automatically." };
    }
  }
  if (!manual && rec && rec.status === "failed" && (rec.interrupted || (rec.attempts || 0) >= MAX_AUTO_ATTEMPTS)) {
    return { status: "skipped", message: `Stopped after ${rec.attempts} failed attempts today. Use the manual button.` };
  }

  let manifest;
  try {
    const res = await fetchImpl(`${base}/social/${date}/manifest.json?t=${now}`);
    if (!res.ok) return { status: "skipped", message: `Today's Reel (${date}) is not ready yet.` };
    manifest = await res.json();
  } catch {
    return { status: "skipped", message: `Today's Reel (${date}) is not ready yet.` };
  }
  if (!manifest || !manifest.captions) return { status: "skipped", message: `Today's Reel (${date}) has no captions yet.` };

  let token;
  try {
    token = await accessToken(kv, p, { now, fetchImpl });
  } catch (e) {
    const attempts = ((rec && rec.attempts) || 0) + 1;
    await putPosted(kv, p, date, { status: "failed", attempts, error: cleanError(e), failedAt: now });
    return { status: "failed", message: cleanError(e) };
  }
  if (!token) return { status: "skipped", message: `${LABEL[p]} is not connected.` };

  const attempts = ((rec && rec.attempts) || 0) + 1;
  // Claim the day before any upload starts, so a parallel run can't post twice.
  await putPosted(kv, p, date, { status: "in-progress", attempts, startedAt: now, manual });
  try {
    const out = await (p === "tiktok" ? postTikTok : postYouTube)(env, { token, manifest, base, date, fetchImpl, sleep, tiktokAudited, publishAt: p === "youtube" ? publishAt : "" });
    await putPosted(kv, p, date, { status: "posted", attempts, manual, postedAt: Date.now(), ...out });
    return { status: "posted", message: `Posted to ${LABEL[p]}${out.note ? ". " + out.note : "."}` };
  } catch (e) {
    const error = cleanError(e);
    await putPosted(kv, p, date, { status: "failed", attempts, manual, error, failedAt: Date.now() });
    return { status: "failed", message: error };
  }
}

// Weekly long video (scripts/weekly-video.mjs, rendered on Sundays into social/weekly/<date>/):
// uploaded once, the same evening window as the Shorts. Quiet when there is no video that day.
export async function postYouTubeWeekly(env, { manual = false, base, now = Date.now(), fetchImpl = fetch, sleep = sleepDefault, publishAt = "" } = {}) {
  const kv = env.SENDFAIR_KV;
  const date = nairobiDate(now);
  const rec = await getPosted(kv, "youtube-weekly", date);
  if (rec && (rec.status === "posted" || rec.status === "in-progress" || (!manual && (rec.attempts || 0) >= MAX_AUTO_ATTEMPTS))) return { status: "skipped", message: "Weekly video already handled today." };
  let manifest;
  try {
    const res = await fetchImpl(`${base}/social/weekly/${date}/manifest.json?t=${now}`);
    if (!res.ok) return { status: "skipped", message: "No weekly video today." };
    manifest = await res.json();
  } catch { return { status: "skipped", message: "No weekly video today." }; }
  const cap = (manifest && manifest.youtube) || null;
  if (!cap || !cap.title) return { status: "skipped", message: "The weekly video has no title." };
  const token = await accessToken(kv, "youtube", { now, fetchImpl });
  if (!token) return { status: "skipped", message: "YouTube is not connected." };
  const attempts = ((rec && rec.attempts) || 0) + 1;
  await putPosted(kv, "youtube-weekly", date, { status: "in-progress", attempts, startedAt: now, manual });
  try {
    const out = await postYouTube(env, { token, manifest, cap, base, date, fetchImpl, sleep, dir: `social/weekly/${date}`, videoNames: ["video.mp4"], publishAt });
    await putPosted(kv, "youtube-weekly", date, { status: "posted", attempts, manual, postedAt: Date.now(), ...out });
    return { status: "posted", message: `Weekly video posted to YouTube${out.note ? ". " + out.note : "."}` };
  } catch (e) {
    const error = cleanError(e);
    await putPosted(kv, "youtube-weekly", date, { status: "failed", attempts, manual, error, failedAt: Date.now() });
    return { status: "failed", message: error };
  }
}

// Cron entry: each switched-on platform, one after the other. Quiet when the Reel isn't rendered yet.
export async function runSocialCron(env, opts = {}) {
  const out = {};
  if (!env.SENDFAIR_KV) return out;
  const now = opts.now || Date.now();
  const slot = slotTime(nairobiDate(now), opts.postAtUtc);
  // Before 19:30 Nairobi: only YouTube, uploaded ahead with publishAt (when there is time for it).
  const before = now < slot;
  const ahead = before && slot - now >= YT_LEAD_MS;
  const publishAt = ahead ? new Date(slot).toISOString().replace(/\.\d{3}Z$/, "Z") : "";
  const settings = await getSettings(env.SENDFAIR_KV);
  for (const p of PLATFORMS) {
    if (!settings[p]) { out[p] = "off"; continue; }
    const tok = await getTokens(env.SENDFAIR_KV, p);
    if (!tok) { out[p] = "not connected"; continue; }
    if (before && (p !== "youtube" || !ahead)) { out[p] = "waits for the posting time"; continue; }
    const r = await postPlatform(env, p, { ...opts, publishAt });
    out[p] = r.status === "skipped" ? "skipped: " + r.message : r.status;
    if (p === "youtube") {
      try { const w = await postYouTubeWeekly(env, { ...opts, publishAt }); if (w.status !== "skipped") out["youtube-weekly"] = w.status + (w.status === "failed" ? ": " + w.message : ""); } catch (e) { out["youtube-weekly"] = "failed: " + cleanError(e); }
    }
    if (p === "youtube" && r.status === "skipped") {
      try { const x = await retryYouTubeExtras(env, { base: opts.base, now, fetchImpl: opts.fetchImpl || fetch }); if (x) out[p] += "; " + x; } catch (e) { out[p] += "; extras retry failed: " + cleanError(e); }
      try { const x = await retryYouTubeExtras(env, { base: opts.base, now, fetchImpl: opts.fetchImpl || fetch, kind: "youtube-weekly" }); if (x) out["youtube-weekly"] = x; } catch (e) { out["youtube-weekly"] = "extras retry failed: " + cleanError(e); }
    }
  }
  return out;
}
