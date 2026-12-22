// Renders the day's Reel: 1080x1920 stills in the brand style, encoded to H.264 MP4 with ffmpeg
// (preset veryfast, no audio track). Also writes the 1080x1350 image post, the cover and the
// ready-to-paste captions. Every final number comes from data/social/plan.json, which is built from
// the same ranking as the site. Without ffmpeg it still writes the stills and the manifest.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import * as D from "./reel-design.mjs";
import { THEMES, pickTheme } from "./reel-themes.mjs";

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const plan = read("data/social/plan.json");
const schedule = plan.schedule || read("data/social/schedule.json");
// REEL_PLATFORM=facebook (22 Dec 2026): the Facebook Reel workflow renders its own copy into
// data/social/reels/<date>/facebook/, in a look from schedule.reelThemes minus schedule.fbSkipThemes,
// opened by the owner's clip when there is one. The normal run (all other platforms) is unchanged.
const FB_ONLY = process.env.REEL_PLATFORM === "facebook";
const OUT = FB_ONLY ? `data/social/reels/${plan.date}/facebook` : `data/social/reels/${plan.date}`;
const W = 1080, H = 1920;

// resvg-wasm cannot see system fonts, so the brand font ships with the repo (Figtree, SIL OFL 1.1,
// converted from the @fontsource WOFF files to TTF). The same files are used on every machine.
const FONT_FILES = ["src/fonts/figtree-latin-400-normal.ttf", "src/fonts/figtree-latin-700-normal.ttf"];
const FONT_BUFFERS = FONT_FILES.filter((f) => fs.existsSync(f)).map((f) => new Uint8Array(fs.readFileSync(f)));
if (FONT_BUFFERS.length < 2) throw new Error("Figtree TTFs missing in src/fonts/");
const FONT_FAMILY = "Figtree";

let wasmReady = false;
async function renderPng(svg) {
  if (!wasmReady) { await initWasm(fs.readFileSync("node_modules/@resvg/resvg-wasm/index_bg.wasm")); wasmReady = true; }
  const clean = svg.replaceAll('font-family="Arial, Helvetica, sans-serif"', `font-family="${FONT_FAMILY}"`);
  return new Resvg(clean, { fitTo: { mode: "width", value: W }, font: { fontBuffers: FONT_BUFFERS, defaultFontFamily: FONT_FAMILY } }).render().asPng();
}
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// The series name (plan.reel.series, set in social-content.mjs) labels the first frame; these are only
// for plans built before series existed.
const TAG = { route: "Rate of the day", "best-vs-average": "Best vs average", house: "What it costs to build", material: "Build back home", tip: "Sender's tip", "rate-move": "Rate alert", wallet: "Mobile money check", "school-fees": "School fees", "quote-check": "Is your quote fair?" };
const BUILDING = new Set(["house", "material", "quote-check"]);
const prettyDate = (d) => { const x = new Date(String(d || "") + "T00:00:00Z"); return isNaN(x.getTime()) ? String(d || "") : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
const numPrefix = (value) => { const m = String(value).match(/^([A-Z]{3})\s/); return m ? m[1] + " " : ""; };
function countValue(row, k) {
  if (typeof row.final !== "number" || !isFinite(row.final)) return row.value;
  if (/^[+-]?\d+(\.\d+)?%$/.test(String(row.value).trim())) { const v = (row.final * k).toFixed(1); return `${String(row.value).trim().startsWith("+") && row.final * k > 0 ? "+" : ""}${v}%`; }
  const prefix = numPrefix(row.value);
  return `${prefix}${Math.round(row.final * k).toLocaleString("en")}`;
}
// Photos are downloaded into data/social/photo-cache/ by scripts/fetch-reel-photos.mjs (Unsplash
// License: free for commercial use). Without them the frames use the country gradient.
function photosFor(cid, date) {
  let list = {};
  try { list = read("data/social/photos.json"); } catch {}
  const ids = ((list.countries || {})[cid] || []).map((p) => p.id).filter((id) => fs.existsSync(`data/social/photo-cache/${id}.jpg`));
  if (!ids.length) return { a: null, b: null };
  // Owner (9 Dec 2026): new photos for a country on every cycle. The visit number is how many earlier
  // days posted a Reel for this country (data/social/log.json), so each visit moves on to the next pair
  // of photos (hook and ending differ) and only comes back to the first pair once all have been used.
  let visit = 0;
  try {
    const days = new Set((read("data/social/log.json").attempts || [])
      .filter((a) => a.type === "reel" && a.status === "posted" && a.date < date && countryOf(a.route) === cid)
      .map((a) => a.date));
    visit = days.size;
  } catch {
    const [y, m, d] = String(date).split("-").map(Number);
    visit = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000 / 17) || 0;
  }
  const at = (n) => D.asset(`data/social/photo-cache/${ids[(visit * 2 + n) % ids.length]}.jpg`, "image/jpeg");
  return { a: at(0), b: ids.length > 1 ? at(1) : at(0) };
}
// Neighbouring styles a country can borrow so the same beat doesn't come back every visit
// (owner, 9 Dec 2026: "I don't want the dull sounds every day").
const REGION = {
  east: ["kenya", "tanzania", "uganda", "rwanda", "ethiopia"],
  west: ["nigeria", "ghana", "ivorycoast", "senegal", "mali", "cameroon"],
  central: ["drc", "cameroon", "zambia", "zimbabwe", "southafrica"],
  north: ["egypt", "morocco"]
};
function pickTrack(cid, date, musicDir) {
  if (!fs.existsSync(musicDir)) return null;
  const have = new Set(fs.readdirSync(musicDir).filter((f) => /\.(mp3|m4a)$/i.test(f)));
  let list = [];
  try { list = JSON.parse(fs.readFileSync("data/social/music.json", "utf8")).tracks || []; } catch {}
  list = list.filter((t) => have.has(t.file));
  const own = list.filter((t) => (t.countries || []).includes(cid));
  const near = new Set(Object.values(REGION).filter((r) => r.includes(cid)).flat());
  const region = list.filter((t) => !own.includes(t) && (t.countries || []).some((c) => near.has(c)));
  const def = list.filter((t) => t.default);
  // The country's own tracks, then (on alternate visits) its region's, so each country rotates.
  const pool = [...own, ...region];
  const use = pool.length ? pool : def.length ? def : list.length ? list : [...have].sort().map((file) => ({ file }));
  if (!use.length) return null;
  const day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  return path.join(musicDir, use[day % use.length].file);
}
// A different starting point in the track each day (0–60% in), so even a repeat track sounds new.
function trackStart(track, date) {
  try {
    const d = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", track]).toString());
    const h = parseInt(createHash("sha256").update(date + track).digest("hex").slice(0, 6), 16) / 0xffffff;
    return d > 12 ? Math.floor(d * 0.6 * h) : 0;
  } catch { return 0; }
}

function countryOf(route) {
  const recv = new Set(read("data/corridors.json").receivers.map((r) => r.id));
  const parts = String(route || "").split("-");
  return parts.find((x) => recv.has(x)) || "";
}
const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();

// ---------- Facebook opener (assets/fb-opener) ----------
const OPENER_DIR = path.join(process.cwd(), "assets/fb-opener");
const OPENER_MAX = 3; // seconds of the owner's clip that open the Facebook Reel
function pickOpener(date) {
  if (!fs.existsSync(OPENER_DIR)) return null;
  const clips = fs.readdirSync(OPENER_DIR).filter((f) => /\.(mp4|mov|m4v)$/i.test(f)).sort();
  if (!clips.length) return null;
  const n = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  return path.join(OPENER_DIR, clips[((n % clips.length) + clips.length) % clips.length]);
}
// Joins the opener (scaled and cropped to 1080x1920, at most OPENER_MAX s) and the Reel into
// reel-fb.mp4. Returns the opener's length in seconds, or 0 if it couldn't be made.
function buildFbReel(opener, base) {
  try {
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-show_entries", "stream=codec_type", "-of", "json", opener]).toString());
    const secs = Math.min(OPENER_MAX, Number(probe.format.duration) || 0);
    if (!(secs > 0.5)) return 0;
    const hasAudio = (probe.streams || []).some((x) => x.codec_type === "audio");
    const args = ["-y", "-t", secs.toFixed(2), "-i", opener, "-i", base];
    if (!hasAudio) args.push("-f", "lavfi", "-t", secs.toFixed(2), "-i", "anullsrc=r=44100:cl=stereo");
    const a0 = hasAudio ? "[0:a]" : "[2:a]";
    const graph = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,setsar=1,format=yuv420p[v0];[1:v]fps=30,setsar=1,format=yuv420p[v1];${a0}aresample=44100,aformat=channel_layouts=stereo[a0];[1:a]aresample=44100,aformat=channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`;
    execFileSync("ffmpeg", [...args, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-maxrate", "8M", "-bufsize", "16M", "-profile:v", "high", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "reel-fb.mp4"], { cwd: OUT, stdio: "ignore" });
    return secs;
  } catch (e) { console.error("Facebook opener failed (Facebook gets the normal Reel):", e.message); try { fs.rmSync(path.join(OUT, "reel-fb.mp4"), { force: true }); } catch {} return 0; }
}
function shiftSrt(srt, offset) {
  const toS = (t) => { const [h, m, rest] = t.split(":"); const [sec, ms] = rest.split(","); return +h * 3600 + +m * 60 + +sec + +ms / 1000; };
  const fmt = (t) => { const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  return srt.replace(/(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})/g, (_, a, b) => `${fmt(toS(a) + offset)} --> ${fmt(toS(b) + offset)}`);
}

async function main() {
  fs.mkdirSync(path.join(OUT, "frames"), { recursive: true });
  const reel = plan.reel;
  const tag = (reel.series && reel.series.name) || TAG[reel.template] || "";
  const frames = [];
  const release = (name, svg, secs, hold = false) => frames.push({ name, svg, secs, hold: hold || secs >= 1 });
  const cid = countryOf(reel.route);
  const recv = read("data/corridors.json").receivers.find((r) => r.id === cid);
  const photos = photosFor(cid, plan.date);
  const ctx = { seed: plan.date, template: reel.template, ticker: reel.numbers.map((r) => `${String(r.label).toUpperCase()}: ${r.value}`).join("   ·   "), cid, country: recv ? recv.name : "", pal: D.palette(cid), photoA: photos.a, photoB: photos.b, date: prettyDate(reel.checkDate), providers: read("data/providers.json").providers, building: BUILDING.has(reel.template),
    ...(reel.template === "material" ? { noBadge: true, lastNote: "the highest of these four, in dollars" } : {}),
    ...({ wallet: { lastNote: "more in the wallet than the lowest" }, "school-fees": { lastNote: "to send, fee included, best service today" }, "quote-check": { lastNote: "listed price, not a quote" } }[reel.template] || {}) };
  // A different look each day (schedule.reelThemes; REEL_THEME forces one for tests).
  const themeList = schedule.reelThemes || read("data/social/schedule.json").reelThemes;
  const fbList = themeList.filter((t) => !(schedule.fbSkipThemes || []).includes(t));
  const theme = process.env.REEL_THEME || pickTheme(plan.date, FB_ONLY && fbList.length ? fbList : themeList, reel.numbers);
  const L = THEMES[theme] || { hook: D.hookFrame, row: D.rowFrame, cta: D.ctaFrame };
  console.log(`Look: ${theme}`);
  // Hook: slow zoom over the photo (or the gradient), 2.4 s.
  // Hook: headline readable from the first frame, slow zoom, 1.8 s.
  const hookStep = String(reel.hook).length > 60 ? 0.16 : String(reel.hook).length > 40 ? 0.12 : 0.1; // ~1.8–2.9 s, longer for long headlines
  for (let i = 0; i < 18; i++) release("hook", L.hook(ctx, reel.hook, tag, i / 17), hookStep);
  // Each number: the card slides up while the figure counts, then holds.
  reel.numbers.forEach((row, idx) => {
    const steps = [0.2, 0.4, 0.6, 0.75, 0.88, 0.96];
    steps.forEach((k, j) => release(`row-${idx}-${j}`, L.row(ctx, reel.hook, reel.numbers, idx, countValue(row, k), Math.min(1, (j + 1) / steps.length)), 0.06));
    // Moving looks (L.motion) animate the hold too: 10 frames with t = 0…1 instead of one still.
    if (L.motion) for (let j = 0; j < 10; j++) release(`row-${idx}`, L.row(ctx, reel.hook, reel.numbers, idx, row.value, 1, j / 9), 0.15, true);
    else release(`row-${idx}`, L.row(ctx, reel.hook, reel.numbers, idx, row.value, 1), 1.5);
  });
  // No separate end card: the call to action ends the reel so it loops straight back to the hook,
  // which keeps viewers watching (completion rate).
  for (let i = 0; i < 6; i++) release("cta", L.cta(ctx, i / 5, 0), i < 5 ? 0.08 : (L.motion ? 0.12 : 1.8));
  if (L.motion) for (let j = 1; j <= 12; j++) release("cta", L.cta(ctx, 1, j / 12), 0.14, true);
  // Keep within schedule.reel.minSeconds–maxSeconds by stretching or trimming the holds.
  let total = frames.reduce((a, f) => a + f.secs, 0);
  // Holds are stretched or shrunk in proportion, so a moving hold (many short frames) keeps its pace.
  const holds = frames.filter((f) => f.hold);
  const holdTotal = holds.reduce((a, f) => a + f.secs, 0);
  const target = total < schedule.reel.minSeconds ? schedule.reel.minSeconds : total > schedule.reel.maxSeconds ? schedule.reel.maxSeconds : total;
  if (target !== total && holdTotal > 0) {
    const factor = Math.max(0.4, (holdTotal + target - total) / holdTotal);
    holds.forEach((f) => { f.secs = f.secs * factor; });
    total = frames.reduce((a, f) => a + f.secs, 0); // the video is cut at this length
  }

  for (let i = 0; i < frames.length; i++) {
    const png = await renderPng(frames[i].svg);
    fs.writeFileSync(path.join(OUT, "frames", String(i).padStart(3, "0") + ".png"), png);
    if (frames[i].name === "hook" && (i === 17 || i === frames.findLastIndex((f) => f.name === "hook"))) fs.writeFileSync(path.join(OUT, "cover.png"), png);
  }
  if (L.cover) fs.writeFileSync(path.join(OUT, "cover.png"), await renderPng(L.cover(ctx, reel.hook, tag)));
  // concat list for ffmpeg (each still held for its duration)
  const concat = frames.map((f, i) => `file 'frames/${String(i).padStart(3, "0")}.png'\nduration ${f.secs.toFixed(3)}`).join("\n") + `\nfile 'frames/${String(frames.length - 1).padStart(3, "0")}.png'\n`;
  fs.writeFileSync(path.join(OUT, "concat.txt"), concat);
  // Closed captions (SRT) of what's on screen, for Facebook, which can't auto-caption reels without speech.
  {
    const ts = (t) => { const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
    const spans = []; let t0 = 0;
    for (const f of frames) {
      const key = f.name === "hook" ? "hook" : f.name === "cta" ? "cta" : f.name.split("-").slice(0, 2).join("-");
      const last = spans[spans.length - 1];
      if (last && last.key === key) last.end = t0 + f.secs; else spans.push({ key, start: t0, end: t0 + f.secs });
      t0 += f.secs;
    }
    const textFor = (k) => k === "hook" ? reel.hook : k === "cta" ? D.ctaFor(ctx).srt : (() => { const r = reel.numbers[Number(k.split("-")[1])]; return r ? `${r.label}: ${r.value}` : ""; })();
    const srt = spans.map((sp, i) => `${i + 1}\n${ts(sp.start)} --> ${ts(sp.end)}\n${textFor(sp.key)}\n`).join("\n");
    fs.writeFileSync(path.join(OUT, "captions.en_US.srt"), srt);
  }

  let mp4 = null;
  if (hasFfmpeg) {
    try {
      // A silent AAC track is included on purpose: Instagram needs an audio stream to mix library music into.
      execFileSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", "concat.txt", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-vf", `fps=30,scale=w='trunc(${W}*(1+0.03*t/${Math.max(6, Math.ceil(total || 12))})/2)*2':h=-2:eval=frame:flags=bicubic,crop=${W}:${H},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-maxrate", "8M", "-bufsize", "16M", "-profile:v", "high", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", "reel.mp4"], { cwd: OUT, stdio: "ignore" });
      mp4 = "reel.mp4";
      console.log(`Reel: ${OUT}/reel.mp4 (${(fs.statSync(path.join(OUT, mp4)).size / 1048576).toFixed(1)} MB, ${total.toFixed(1)}s)`);
      // reel-music.mp4: the same video with a royalty-free music bed in the style of the reel's country
      // (data/social/music.json → tracks[].countries; the workflow downloads them into assets/music).
      // pickTrack: the country's own tracks first, then the default track, then any track; one per day in turn.
      const musicDir = path.join(process.cwd(), "assets/music");
      const track = pickTrack(cid, plan.date, musicDir);
      if (track) {
        const fadeOut = Math.max(0, total - 1.2).toFixed(2);
        // Punchier than before: louder, a little more bass and presence, compressed so it hits on phones.
        execFileSync("ffmpeg", ["-y", "-i", "reel.mp4", "-stream_loop", "-1", "-ss", String(trackStart(track, plan.date)), "-i", track, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", `bass=g=4:f=90,treble=g=2,acompressor=threshold=-18dB:ratio=3:attack=10:release=200,volume=1.1,alimiter=limit=0.95,afade=t=in:d=0.2,afade=t=out:st=${fadeOut}:d=1.2`, "-c:a", "aac", "-b:a", "160k", "-t", total.toFixed(2), "-movflags", "+faststart", "reel-music.mp4"], { cwd: OUT, stdio: "ignore" });
        console.log(`Reel with music: ${OUT}/reel-music.mp4 (${path.basename(track)} for ${cid})`);
      }
      // Facebook opener (22 Dec 2026, owner chose the Facebook reach fix): Facebook stops showing a Reel
      // when the first seconds lose people, so when the owner has put a short clip of himself in
      // assets/fb-opener/ (face or voice, e.g. "Before you send money home, watch this"), the Facebook
      // version opens with it (first 3 s, one clip per day in turn). No clip = no change.
      const opener = FB_ONLY ? pickOpener(plan.date) : null;
      if (opener) {
        const base = fs.existsSync(path.join(OUT, "reel-music.mp4")) ? "reel-music.mp4" : "reel.mp4";
        const offset = buildFbReel(opener, base);
        if (offset > 0) {
          const srt = fs.readFileSync(path.join(OUT, "captions.en_US.srt"), "utf8");
          fs.writeFileSync(path.join(OUT, "captions-fb.en_US.srt"), shiftSrt(srt, offset));
          console.log(`Facebook version: ${OUT}/reel-fb.mp4 (opens with ${path.basename(opener)}, ${offset.toFixed(1)}s)`);
        }
      }
    } catch (e) { console.error("ffmpeg failed:", e.message); }
  } else {
    console.log("ffmpeg not found: wrote the stills and manifest only.");
  }

  const image = plan.image || { headline: reel.hook, rows: reel.numbers.slice(0, 3), footnote: `Source: SendFair (sendfair.africa) · checked ${reel.checkDate}`, cta: "sendfair.africa", link: "" };
  const imagePng = await renderPng(D.imagePost(ctx, image));
  fs.writeFileSync(path.join(OUT, "image.png"), imagePng);
  if (plan.image) fs.writeFileSync(path.join(OUT, `image-${plan.date}.png`), imagePng);
  // Carousel slides (carousel days only): 1080x1350 (4:5), the same renderer, fonts, palette and
  // photos as the Reel. Instagram only accepts JPEG, so each slide is encoded to a high-quality JPEG
  // (q 2, 4:4:4 chroma so text edges stay sharp). Without ffmpeg the PNGs are kept for review.
  let carouselFiles = null;
  if (plan.carousel) {
    const rows = reel.numbers;
    const total = rows.length + 3;
    const svgs = [D.carouselCover(ctx, reel.hook, tag, total), ...rows.map((_, i) => D.carouselRow(ctx, reel.hook, rows, i, i + 2, total)), D.carouselInsight(ctx, plan.carousel.insight, total - 1, total), D.carouselCta(ctx, total, total)];
    carouselFiles = [];
    for (let i = 0; i < svgs.length; i++) {
      const png = path.join(OUT, `carousel-${i + 1}.png`);
      fs.writeFileSync(png, await renderPng(svgs[i]));
      if (hasFfmpeg) {
        const jpg = `carousel-${i + 1}.jpg`;
        execFileSync("ffmpeg", ["-nostdin", "-y", "-v", "error", "-i", png, "-pix_fmt", "yuvj444p", "-q:v", "2", path.join(OUT, jpg)]);
        carouselFiles.push(jpg);
      } else carouselFiles.push(`carousel-${i + 1}.png`);
    }
    for (const platform of ["instagram", "facebook"]) {
      fs.writeFileSync(path.join(OUT, `caption-carousel-${platform}.txt`), plan.carousel.captions[platform] + "\n");
    }
    console.log(`Carousel: ${carouselFiles.length} slides (${hasFfmpeg ? "JPEG" : "PNG only, no ffmpeg"})`);
  }
  for (const platform of ["instagram", "facebook", "tiktok"]) {
    fs.writeFileSync(path.join(OUT, `caption-${platform}.txt`), reel.captions[platform] + "\n");
  }
  const yt = reel.captions.youtube;
  if (yt) fs.writeFileSync(path.join(OUT, "caption-youtube.txt"), `${yt.title}\n\n${yt.description}\n`);
  const manifest = {
    date: plan.date, template: plan.template, route: plan.route, theme, durationSeconds: +total.toFixed(1),
    checkedAt: reel.checkedAt, checkDate: reel.checkDate, numbers: reel.numbers,
    files: { reel: mp4, cover: "cover.png", image: "image.png", captions: ["instagram", "facebook", "tiktok", ...(yt ? ["youtube"] : [])] },
    // Final captions per platform. youtube is { title, description }. The Worker reads this file from
    // R2 to post the same Reel to TikTok and YouTube Shorts.
    captions: reel.captions,
    series: reel.series || null,
    question: reel.question || "",
    links: reel.links || null,
    comments: reel.comments || null,
    image,
    carousel: carouselFiles ? { slides: carouselFiles, captions: plan.carousel.captions } : null
  };
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");

  if (schedule.tiktok === false && !FB_ONLY) {
    const tt = `data/social/tiktok/${plan.date}`;
    fs.mkdirSync(tt, { recursive: true });
    if (mp4) fs.copyFileSync(path.join(OUT, mp4), path.join(tt, "reel.mp4"));
    fs.copyFileSync(path.join(OUT, "cover.png"), path.join(tt, "cover.png"));
    fs.writeFileSync(path.join(tt, "caption.txt"), reel.captions.tiktok + "\n");
    fs.writeFileSync(path.join(tt, "README.txt"), "TikTok posting is off (or the developer app is not audited yet). Upload reel.mp4 by hand with this caption.\n");
  }
  console.log(`Plan ${plan.date}: ${plan.template}, ${frames.length} stills, ${total.toFixed(1)}s${mp4 ? "" : " (no MP4)"}`);
}

await main();
