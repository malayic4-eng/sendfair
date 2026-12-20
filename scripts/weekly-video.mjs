// Weekly long YouTube video (1920x1080, about 3 minutes): "Best rates to send money to Africa this
// week". One chapter per country (photo title card, then the top three services appearing one by one,
// the lowest and the gap), a summary table of every winner, and a subscribe card. Every figure comes
// from weeklyData() in social-content.mjs, the same ranking as the site and the daily Reels.
// Writes data/social/weekly/<date>/{video.mp4, thumb.png, captions.en_US.srt, manifest.json}.
// The Worker uploads it to YouTube on Sunday evening (functions/social/post.js).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import { weeklyData, nairobiDate } from "./social-content.mjs";
import { palette, esc, asset, FLAGS } from "./reel-design.mjs";

const W = 1920, H = 1080, FONT = "Figtree";
const date = process.env.WEEKLY_DATE || nairobiDate(new Date());
const OUT = `data/social/weekly/${date}`;
const SITE = "https://sendfair.africa";
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "frames"), { recursive: true });

const FONT_BUFFERS = ["src/fonts/figtree-latin-400-normal.ttf", "src/fonts/figtree-latin-700-normal.ttf"].map((f) => new Uint8Array(fs.readFileSync(f)));
let ready = false;
async function png(svg, width = W) {
  if (!ready) { await initWasm(fs.readFileSync("node_modules/@resvg/resvg-wasm/index_bg.wasm")); ready = true; }
  // Free the WASM objects after each frame. Hundreds of 1920px frames otherwise exhaust resvg and crash with "unreachable".
  const renderer = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { fontBuffers: FONT_BUFFERS, defaultFontFamily: FONT } });
  const image = renderer.render();
  const buf = Uint8Array.from(image.asPng());
  image.free();
  renderer.free();
  return buf;
}
const t = (x, y, size, fill, txt, o = {}) => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${o.bold ? 700 : 400}" fill="${fill}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.opacity != null ? ` opacity="${o.opacity}"` : ""}${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${txt}</text>`;
const svg = (defs, body, w = W, h = H) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
const pretty = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const ease = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);

// Landscape photos (data/social/photo-cache/<id>-wide.jpg, fetched by fetch-reel-photos.mjs --wide);
// the week number picks a different photo each week. No photo → the country gradient.
const photos = JSON.parse(fs.readFileSync("data/social/photos.json", "utf8")).countries || {};
const week = Math.floor(Date.parse(date + "T00:00:00Z") / (7 * 86400e3));
function photoFor(cid, n = 0) {
  const list = photos[cid] || [];
  for (let i = 0; i < list.length; i++) {
    const p = list[(week + n + i) % list.length];
    const hit = asset(`data/social/photo-cache/${p.id}-wide.jpg`, "image/jpeg");
    if (hit) return hit;
  }
  return null;
}
function bg(cid, photo, zoom = 1, dim = 0.55) {
  const pal = palette(cid);
  const defs = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.top}"/><stop offset="1" stop-color="${pal.bottom}"/></linearGradient>
<linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${pal.bottom}" stop-opacity="0.92"/><stop offset="0.55" stop-color="${pal.bottom}" stop-opacity="0.55"/><stop offset="1" stop-color="${pal.bottom}" stop-opacity="0.15"/></linearGradient>
<radialGradient id="glow" cx="0.9" cy="0.1" r="0.6"><stop offset="0" stop-color="${pal.accent}" stop-opacity="0.35"/><stop offset="1" stop-color="${pal.accent}" stop-opacity="0"/></radialGradient>`;
  const pw = W * zoom, ph = H * zoom;
  const body = photo
    ? `<rect width="${W}" height="${H}" fill="${pal.bottom}"/><image href="${photo}" x="${(W - pw) / 2}" y="${(H - ph) / 2}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="url(#side)" opacity="${dim / 0.55}"/><rect width="${W}" height="${H}" fill="url(#glow)"/>`
    : `<rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#glow)"/><circle cx="${W + 40}" cy="${H * 0.55}" r="380" fill="none" stroke="${pal.accent}" stroke-width="50" opacity="0.16"/>`;
  return { pal, defs, body };
}
const brand = (pal) => `<g transform="translate(80,64)"><rect width="72" height="72" rx="20" fill="#fff"/>${t(36, 49, 36, pal.bottom, "SF", { bold: true, anchor: "middle" })}${t(92, 49, 34, "#fff", "SendFair", { bold: true })}</g>`;
function badge(cid, name, x, y) {
  const f = FLAGS[cid];
  if (f) return `<g transform="translate(${x},${y})"><clipPath id="fl"><rect width="96" height="64" rx="12"/></clipPath><g clip-path="url(#fl)">${f(96, 64)}</g><rect width="96" height="64" rx="12" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="3"/></g>`;
  const w = name.length * 19 + 48;
  return `<g transform="translate(${x},${y})"><rect width="${w}" height="64" rx="32" fill="#fff" fill-opacity="0.18" stroke="#fff" stroke-opacity="0.5" stroke-width="2"/>${t(w / 2, 43, 30, "#fff", esc(name), { bold: true, anchor: "middle" })}</g>`;
}
const footer = (pal, txt) => `${t(80, H - 56, 26, "#fff", esc(txt), { opacity: 0.8 })}<rect x="80" y="${H - 40}" width="120" height="7" rx="3.5" fill="${pal.accent}"/>`;

function introFrame(k, d) {
  const b = bg("kenya", photoFor(d.countries[0]?.cid || "kenya", 1), 1 + 0.04 * k);
  const n = d.countries.length;
  return svg(b.defs, b.body + brand(b.pal) +
    `<g transform="translate(80,${330 - 30 * ease(k * 2)})" opacity="${ease(k * 2)}">
${t(0, 0, 30, b.pal.accent, "WEEKLY RATE CHECK", { bold: true, ls: 4 })}
${t(0, 110, 96, "#fff", "Best rates to send money", { bold: true })}
${t(0, 220, 96, "#fff", `to Africa this week`, { bold: true })}
${t(0, 310, 40, "#fff", `${n} countries · checked ${esc(pretty(d.checkDate))}`, { opacity: 0.9 })}</g>` + footer(b.pal, "Independent comparison · sendfair.africa"));
}
function titleFrame(c, i, n, k) {
  const b = bg(c.cid, photoFor(c.cid), 1.02 + 0.05 * k);
  const e = ease(k * 2.5);
  return svg(b.defs, b.body + brand(b.pal) + badge(c.cid, c.to, W - 80 - (FLAGS[c.cid] ? 96 : c.to.length * 19 + 48), 68) +
    `<g transform="translate(${80 - 60 * (1 - e)},440)" opacity="${e}">
${t(0, 0, 30, b.pal.accent, `${i + 1} OF ${n}`, { bold: true, ls: 4 })}
${t(0, 120, 120, "#fff", esc(c.to), { bold: true })}
${t(0, 210, 48, "#fff", `Sending ${esc(c.send)} from ${esc(c.from)}`, { opacity: 0.95 })}</g>` + footer(b.pal, `Checked ${pretty(c.checkDate || "")}`.replace("Checked Invalid Date", "")));
}
function resultsFrame(c, shown, k) {
  const b = bg(c.cid, photoFor(c.cid), 1.07, 0.75);
  const logo = (id) => asset(`src/logos/${id}.png`, "image/png");
  const rows = c.top.map((r, j) => ({ ...r, label: ["Best", "Second", "Third"][j] }));
  const cardX = 860, cardW = 980, rowH = 150;
  let body = b.body + brand(b.pal) + badge(c.cid, c.to, W - 80 - (FLAGS[c.cid] ? 96 : c.to.length * 19 + 48), 68);
  body += `<g transform="translate(80,330)">${t(0, 0, 30, b.pal.accent, "WHO PAYS THE MOST", { bold: true, ls: 4 })}${t(0, 100, 84, "#fff", esc(c.to), { bold: true })}${t(0, 175, 40, "#fff", `${esc(c.send)} from ${esc(c.from)}`, { opacity: 0.92 })}${t(0, 245, 32, "#fff", `${c.count} services checked`, { opacity: 0.75 })}</g>`;
  rows.forEach((r, j) => {
    if (j > shown) return;
    const e = j === shown ? ease(k) : 1;
    const y = 250 + j * (rowH + 22) + 40 * (1 - e);
    const best = j === 0;
    const lg = logo(r.id);
    body += `<g transform="translate(${cardX},${y})" opacity="${e}"><rect width="${cardW}" height="${rowH}" rx="28" fill="#fff"/>${best ? `<rect width="14" height="${rowH}" rx="7" fill="${b.pal.accent}"/>` : ""}
${lg ? `<image href="${lg}" x="44" y="${(rowH - 76) / 2}" width="76" height="76"/>` : `<circle cx="82" cy="${rowH / 2}" r="38" fill="${b.pal.top}"/>`}
${t(150, 64, 30, "#667085", r.label.toUpperCase(), { bold: true, ls: 2 })}${t(150, 112, 44, "#101828", esc(r.name), { bold: true })}
${t(cardW - 44, 98, 54, best ? b.pal.bottom : "#101828", esc(r.value), { bold: true, anchor: "end" })}</g>`;
  });
  if (shown >= rows.length) {
    const e = ease(k);
    const y = 250 + rows.length * (rowH + 22) + 20;
    body += `<g transform="translate(${cardX},${y})" opacity="${e}"><rect width="${cardW}" height="120" rx="28" fill="#000" fill-opacity="0.45" stroke="#fff" stroke-opacity="0.25" stroke-width="2"/>
${t(44, 52, 30, "#fff", `Lowest: ${esc(c.lowest.name)} · ${esc(c.lowest.value)}`, { opacity: 0.9 })}${t(44, 96, 34, b.pal.accent, `${esc(c.gap)} more with ${esc(c.top[0].name)}`, { bold: true })}</g>`;
  }
  return svg(b.defs, body + footer(b.pal, `Compare any amount: ${c.link.replace(/^https:\/\//, "").replace(/\?.*$/, "")}`));
}
function summaryFrame(d, k) {
  const b = bg("ghana", null);
  const list = d.countries;
  const cols = list.length > 9 ? 2 : 1, perCol = Math.ceil(list.length / cols);
  const rowH = Math.min(78, Math.floor(680 / perCol));
  let body = b.body + brand(b.pal) + `${t(80, 230, 64, "#fff", "This week's winners", { bold: true })}`;
  list.forEach((c, i) => {
    const col = Math.floor(i / perCol), row = i % perCol;
    const e = ease(k * 3 - i * 0.12);
    const x = 80 + col * 900, y = 300 + row * rowH;
    body += `<g transform="translate(${x},${y})" opacity="${e}"><rect width="860" height="${rowH - 12}" rx="${(rowH - 12) / 2}" fill="#fff" fill-opacity="0.12"/>${t(32, rowH * 0.55, Math.round(rowH * 0.38), "#fff", esc(c.to), { bold: true })}${t(400, rowH * 0.55, Math.round(rowH * 0.36), b.pal.accent, esc(c.top[0].name), { bold: true })}${t(840, rowH * 0.55, Math.round(rowH * 0.32), "#fff", esc(c.top[0].value), { anchor: "end", opacity: 0.9 })}</g>`;
  });
  return svg(b.defs, body + footer(b.pal, `Default amounts · checked ${pretty(d.checkDate)} · sendfair.africa`));
}
function outroFrame(k) {
  const b = bg("nigeria", photoFor("nigeria", 2), 1 + 0.03 * k);
  const e = ease(k * 2);
  return svg(b.defs, b.body + brand(b.pal) + `<g opacity="${e}">
${t(80, 420, 88, "#fff", "Rates change every day.", { bold: true })}
${t(80, 520, 48, "#fff", "Compare your own amount before you send:", { opacity: 0.92 })}
<g transform="translate(80,580)"><rect width="640" height="110" rx="55" fill="#fff"/>${t(320, 72, 50, b.pal.bottom, "sendfair.africa", { bold: true, anchor: "middle" })}</g>
<g transform="translate(80,740)"><rect width="560" height="90" rx="45" fill="#cc0000"/>${t(280, 60, 40, "#fff", "🔔 Subscribe for daily checks".replace("🔔 ", ""), { bold: true, anchor: "middle" })}</g></g>` + footer(b.pal, "Ranked by what your family receives, fees and exchange rate included"));
}
function thumbnail(d) {
  const c = d.countries[0];
  const b = bg(c.cid, photoFor(c.cid, 1), 1.0, 0.7);
  const pill = (txt, size, fill, color, x, y) => { const w = Math.round(txt.length * size * 0.56 + 90), h = Math.round(size * 1.8); return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>${t(w / 2, h * 0.68, size, color, esc(txt), { bold: true, anchor: "middle" })}</g>`; };
  return svg(b.defs, b.body + brand(b.pal) + `${t(80, 400, 150, "#fff", "Who pays most?", { bold: true })}${t(80, 560, 110, b.pal.accent, `${d.countries.length} African countries`, { bold: true })}` +
    pill(`Week of ${pretty(d.checkDate).replace(/ \d{4}$/, "")}`, 64, "#fff", b.pal.bottom, 80, 660));
}
// ---- timeline
const d = weeklyData();
if (d.countries.length < 3) { console.log(`weekly video: only ${d.countries.length} countries with data; skipped`); process.exit(0); }
d.countries.forEach((c) => { c.checkDate = d.checkDate; });
const frames = []; // {svg, secs, chapter?, caption?}
const add = (s, secs, extra = {}) => frames.push({ svg: s, secs, ...extra });
for (let i = 0; i < 12; i++) add(introFrame(i / 11, d), i < 11 ? 0.08 : 4.6, i === 0 ? { chapter: "Intro", caption: `Best rates to send money to Africa this week: ${d.countries.length} countries, checked ${pretty(d.checkDate)}` } : {});
d.countries.forEach((c, i) => {
  for (let f = 0; f < 10; f++) add(titleFrame(c, i, d.countries.length, f / 9), f < 9 ? 0.08 : 2.4, f === 0 ? { chapter: `${c.to} (${c.send} from ${c.from})`, caption: `${c.to}: sending ${c.send} from ${c.from}` } : {});
  for (let s = 0; s <= c.top.length; s++) {
    for (let f = 0; f < 6; f++) {
      const hold = s === c.top.length ? 4.2 : 1.9;
      add(resultsFrame(c, s, f / 5), f < 5 ? 0.07 : hold, f === 0 ? { caption: s < c.top.length ? `${["Best", "Second", "Third"][s]}: ${c.top[s].name}, ${c.top[s].value}` : `Lowest: ${c.lowest.name}, ${c.lowest.value}. You get ${c.gap} more with ${c.top[0].name}.` } : {});
    }
  }
});
for (let i = 0; i < 10; i++) add(summaryFrame(d, i / 9), i < 9 ? 0.1 : 9, i === 0 ? { chapter: "This week's winners", caption: "This week's winners: " + d.countries.map((c) => `${c.to}: ${c.top[0].name}`).join(", ") } : {});
for (let i = 0; i < 10; i++) add(outroFrame(i / 9), i < 9 ? 0.08 : 6, i === 0 ? { chapter: "Compare your own amount", caption: "Rates change every day. Compare your own amount at sendfair.africa and subscribe for daily checks." } : {});

let t0 = 0;
for (const f of frames) { f.start = t0; t0 += f.secs; }
const total = t0;
for (let i = 0; i < frames.length; i++) fs.writeFileSync(path.join(OUT, "frames", String(i).padStart(4, "0") + ".png"), await png(frames[i].svg));
fs.writeFileSync(path.join(OUT, "thumb.png"), await png(thumbnail(d), 1280));
fs.writeFileSync(path.join(OUT, "concat.txt"), frames.map((f, i) => `file 'frames/${String(i).padStart(4, "0")}.png'\nduration ${f.secs.toFixed(3)}`).join("\n") + `\nfile 'frames/${String(frames.length - 1).padStart(4, "0")}.png'\n`);

// Captions: one cue per caption, until the next caption starts.
const ts = (x) => { const ms = Math.round(x * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
const cues = frames.filter((f) => f.caption);
fs.writeFileSync(path.join(OUT, "captions.en_US.srt"), cues.map((f, i) => `${i + 1}\n${ts(f.start)} --> ${ts(i + 1 < cues.length ? cues[i + 1].start : total)}\n${f.caption}\n`).join("\n"));

// Video: stills + a looping music bed from assets/music (quiet), else silence.
const music = fs.existsSync("assets/music") ? fs.readdirSync("assets/music").filter((f) => f.endsWith(".mp3")).sort() : [];
const track = music.length ? path.resolve("assets/music", music[week % music.length]) : null;
const audio = track ? ["-stream_loop", "-1", "-i", track] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"];
const af = track ? ["-af", `volume=0.35,afade=t=in:d=1,afade=t=out:st=${(total - 3).toFixed(2)}:d=3`] : [];
execFileSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", "concat.txt", ...audio, "-map", "0:v", "-map", "1:a", "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "6M", "-bufsize", "12M", "-profile:v", "high", ...af, "-c:a", "aac", "-b:a", "160k", "-t", total.toFixed(2), "-movflags", "+faststart", "video.mp4"], { cwd: OUT, stdio: "ignore" });
fs.rmSync(path.join(OUT, "frames"), { recursive: true, force: true });
fs.rmSync(path.join(OUT, "concat.txt"));

// Title, description with chapters (YouTube needs the first at 0:00, at least three, each ≥10 s).
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
const chapters = frames.filter((f) => f.chapter).map((f) => `${mmss(f.start)} ${f.chapter}`);
const title = `Best rates to send money to Africa this week: ${d.countries.length} countries compared (${pretty(d.checkDate).replace(/ \d{4}$/, "")})`;
const lines = d.countries.map((c) => `• ${c.to} (${c.send} from ${c.from}): ${c.top[0].name} pays the most, ${c.top[0].value}. ${c.gap} more than the lowest. ${c.link}`);
const description = [
  `Which money transfer service pays the most this week? We checked ${d.countries.reduce((a, c) => a + c.count, 0)} live quotes across ${d.countries.length} African countries on ${pretty(d.checkDate)}: Wise, Remitly, Western Union, WorldRemit and more. Ranked by what your family receives, with fees and the exchange rate included.`,
  "Chapters:\n" + chapters.join("\n"),
  "This week's winners:\n" + lines.join("\n"),
  `Compare your own amount: ${SITE}/?ref=yt\nPrice a house build back home: ${SITE}/cost-to-build/?ref=yt\nFollow us everywhere: ${SITE}/follow/?ref=yt`,
  "🔔 Subscribe for a daily rate check, and share this with someone who sends money home.",
  "Rates and fees change during the day; always check the final amount before you send.",
  "#sendmoney #remittance #africandiaspora"
].join("\n\n").replace(/[<>]/g, "");
const tags = ["send money to Africa", "best exchange rate", "money transfer comparison", "cheapest way to send money", "Wise vs Remitly", "remittance", "African diaspora", ...d.countries.slice(0, 6).map((c) => `send money to ${c.to}`), "SendFair"];
const manifest = {
  date, kind: "weekly", seconds: Math.round(total), countries: d.countries.map((c) => c.cid),
  youtube: { title: title.slice(0, 100), description: description.slice(0, 4900), tags, playlists: ["Weekly rate check"], comment: "Which country do you send money to, and which service do you use? 👇", language: "en", thumbnail: "thumb.png", shorts: false }
};
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(`weekly video: ${OUT}/video.mp4 (${(fs.statSync(path.join(OUT, "video.mp4")).size / 1048576).toFixed(1)} MB, ${mmss(total)}, ${d.countries.length} countries, ${chapters.length} chapters)`);
