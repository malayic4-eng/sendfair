// Service carousels in the new looks (owner, 10 Dec 2026: the carousels still used the old slide design
// next to the new Reels). The same four looks as the Reels (scripts/reel-themes.mjs: captions, meme,
// news, scrapbook) redrawn for 1080x1350 (4:5) slides: full-colour country photo, outlined text,
// Twemoji stickers, the flag and the local slang sticker. No dark wash, header bar, white cards or
// footer. The carousel takes the same look as the day's Reel, so the two posts match.
//
// Each look draws five kinds of slide: cover, point (a step with title + text), row (one figure),
// insight (what the figures mean) and cta. Key content stays inside x 60–1020 (Instagram's profile
// grid crops 4:5 to 3:4 around the centre).
import { esc, t, wrap, darken, providerLogo, M, FONT, sticker, asset } from "./reel-design.mjs";
import { st, emo, pan, fitSize, NOTE, note, polaroid, pop, isFr, isEA } from "./reel-themes.mjs";

export const CW = 1080, CH = 1350;
const svg45 = (body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">${body}</svg>`;
const BOX = [0, 0, CW, CH];
const flag = (ctx, x, y, size, rot = 0) => (ctx.noBadge ? "" : emo(`flag-${ctx.cid}`, x, y, size, rot));
const mark = (x = M, y = 64, dark = false) => `<g transform="translate(${x},${y})"><rect width="300" height="56" rx="28" fill="${dark ? "#111" : "#fff"}" opacity="0.9"/>${t(150, 38, 28, dark ? "#fff" : "#111", "sendfair.africa", { bold: true, anchor: "middle" })}</g>`;
const shade = (a = 0.5, b = 0.72) => `<defs><linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="${a * 0.6}"/><stop offset="0.35" stop-color="#000" stop-opacity="${a}"/><stop offset="1" stop-color="#000" stop-opacity="${b}"/></linearGradient></defs><rect width="${CW}" height="${CH}" fill="url(#sh)"/>`;
const counter = (n, total, dark = false) => st(CW - M, CH - 60, 34, dark ? "#111" : "#fff", `${n}/${total}`, { anchor: "end", sw: dark ? 0 : 6, stroke: dark ? "#fff" : "#000" });
const swipeCue = (y = CH - 120) => st(CW / 2 - 30, y, 52, "#fff", "SWIPE", { anchor: "middle" }) + emo("1f449", CW / 2 + 120, y - 18, 80);
// Text in lines of a size that fits: [size, maxLines] tried in order; chars per line from the width.
function block(text, width, steps, k = 0.52) {
  for (const [size, max] of steps) { const lines = wrap(text, Math.floor(width / (size * k))); if (lines.length <= max) return { size, lines, lh: Math.round(size * 1.24) }; }
  const [size] = steps[steps.length - 1];
  return { size, lines: wrap(text, Math.floor(width / (size * k))), lh: Math.round(size * 1.24) };
}
const TOPIC_EMOJI = { land: "1f3e0", "fly-home": "2708", christmas: "1f4b8", "stage-payments": "1f9f1", checklist: "2705", "school-fees": "1f4b0" };
const POINT_EMOJI = ["1f440", "2705", "1f6a8", "1f914", "1f525", "1f4f2", "1f64c"];
const topicEmoji = (ctx) => TOPIC_EMOJI[ctx.topic] || (ctx.building ? "1f3d7" : "1f4b8");
const pointEmoji = (i) => POINT_EMOJI[i % POINT_EMOJI.length];
const rowEmoji = (i, n) => (i === n - 1 ? "1f92f" : ["1f440", "1f633", "1f914"][i % 3]);
const ctaOf = (ctx) => ({ l1: "Save this", l2: "for later", sub: "", url: "sendfair.africa", share: "Share with someone who sends money home", ...(ctx.cta || {}) });

// "POV" line for the meme look, per carousel topic, in the country's words.
function pov(ctx) {
  const fr = isFr(ctx), builder = isEA(ctx) ? "fundi" : "builder";
  const L = {
    land: ["POV: someone back home says the plot is ready, just send the money", "POV : on te dit que le terrain est prêt, il suffit d'envoyer l'argent"],
    "fly-home": ["POV: you finally booked the December trip home", "POV : tu as enfin réservé le voyage au pays"],
    christmas: ["POV: the whole family is waiting for your Christmas transfer", "POV : toute la famille attend ton transfert de Noël"],
    "stage-payments": [`POV: the ${builder} asks for the next payment. Again.`, "POV : le maçon demande encore le prochain paiement"],
    checklist: ["POV: you're building a house back home from abroad", "POV : tu construis au pays depuis l'étranger"],
    "school-fees": ["POV: January school fees are coming and you're abroad", "POV : la rentrée arrive et tu es à l'étranger"]
  }[ctx.topic];
  return L ? L[fr ? 1 : 0] : "POV: you check before you pay";
}

// ============ captions: outlined captions over the full-colour photo ============
const captions = {
  cover(ctx, hook, total) {
    const lines = wrap(String(hook).toUpperCase(), 15).slice(0, 5), size = lines.length > 4 ? 84 : lines.length > 3 ? 94 : 104;
    return svg45(pan(ctx.photoA, 0.4, 0, 1.1, BOX) + shade(0.12, 0.6) + mark() + flag(ctx, M + 350, 92, 72) + sticker(ctx, M, 160, 1) +
      emo(topicEmoji(ctx), CW - 150, 180, 150, 10) +
      lines.map((l, i) => st(CW / 2, 720 + (i - (lines.length - 1) / 2) * size * 1.1, size, i === lines.length - 1 ? ctx.pal.accent : "#fff", l, { anchor: "middle" })).join("") +
      swipeCue() + counter(1, total));
  },
  point(ctx, s, idx, count, n, total) {
    const tb = block(String(s.title).toUpperCase(), 900, [[72, 2], [60, 3], [50, 3]], 0.62);
    const bb = block(s.text, 940, [[48, 7], [44, 8], [40, 9], [36, 11]]);
    const hgt = 170 + tb.lines.length * tb.lh + 20 + bb.lines.length * bb.lh;
    const y0 = Math.max(300, Math.round(720 - hgt / 2) + 110), by = y0 + 70 + tb.lines.length * tb.lh;
    return svg45(pan(ctx.photoA, (idx + 1) / (count + 1), idx + 1, 1.18, BOX) + shade(0.5, 0.75) + mark() + flag(ctx, M + 350, 92, 72) +
      st(M, y0 - 40, 150, ctx.pal.accent, String(idx + 1)) + emo(pointEmoji(idx), M + 210, y0 - 90, 110, -10) +
      tb.lines.map((l, i) => st(M, y0 + 60 + i * tb.lh, tb.size, "#fff", l)).join("") +
      bb.lines.map((l, i) => st(M, by + 20 + i * bb.lh, bb.size, "#fff", l, { sw: 6 })).join("") +
      counter(n, total));
  },
  row(ctx, rows, idx, n, total) {
    const r = rows[idx], last = idx === rows.length - 1, logo = providerLogo(ctx, r.label);
    const vs = fitSize(r.value, 920, 170, 0.62);
    return svg45(pan(ctx.photoA, 0.5, idx + 1, 1.2, BOX) + shade(0.3, 0.6) + mark() + flag(ctx, M + 350, 92, 72) +
      (logo ? `<g transform="translate(${CW / 2 - 60},300)"><rect width="120" height="120" rx="30" fill="#fff"/><image href="${logo}" x="14" y="14" width="92" height="92"/></g>` : "") +
      wrap(String(r.label).toUpperCase(), 18).map((l, i) => st(CW / 2, 530 + i * 84, 74, "#fff", l, { anchor: "middle" })).join("") +
      `<g transform="translate(${CW / 2},820) rotate(${last ? -3 : 0})">${st(0, 0, vs, last ? ctx.pal.accent : "#fff", r.value, { anchor: "middle" })}</g>` +
      (last && ctx.lastNote ? wrap(ctx.lastNote, 36).map((l, i) => st(CW / 2, 940 + i * 54, 42, "#fff", l, { anchor: "middle" })).join("") : "") +
      emo(rowEmoji(idx, rows.length), CW - 160, 1080, 140, -12) + counter(n, total));
  },
  insight(ctx, text, n, total) {
    const b = block(String(text).toUpperCase(), 940, [[70, 6], [60, 7], [50, 8]], 0.62);
    const y0 = 700 - ((b.lines.length - 1) * b.lh) / 2;
    return svg45(pan(ctx.photoB || ctx.photoA, 0.7, 3, 1.15, BOX) + shade(0.45, 0.7) + mark() + flag(ctx, M + 350, 92, 72) +
      `<g transform="translate(${M},200) rotate(-3)"><rect width="430" height="72" rx="14" fill="${ctx.pal.accent}"/>${t(215, 50, 34, "#111", "WHAT THIS MEANS", { bold: true, anchor: "middle", ls: 2 })}</g>` +
      b.lines.map((l, i) => st(M, y0 + i * b.lh, b.size, i === b.lines.length - 1 ? ctx.pal.accent : "#fff", l)).join("") + emo("1f525", CW - 160, 1140, 130, 8) + counter(n, total));
  },
  cta(ctx, n, total) {
    const c = ctaOf(ctx), us = c.url.length > 22 ? 44 : 56;
    return svg45(pan(ctx.photoB || ctx.photoA, 0.6, 2, 1.12, BOX) + shade(0.25, 0.65) + mark() + flag(ctx, M + 350, 92, 72) + sticker(ctx, M, 170, 1, true) +
      st(CW / 2, 520, fitSize(c.l1.toUpperCase(), 940, 100, 0.66), "#fff", c.l1.toUpperCase(), { anchor: "middle" }) +
      st(CW / 2, 640, fitSize(c.l2.toUpperCase(), 940, 100, 0.66), ctx.pal.accent, c.l2.toUpperCase(), { anchor: "middle" }) +
      (c.sub ? st(CW / 2, 730, 40, "#fff", c.sub, { anchor: "middle", sw: 6 }) : "") +
      `<g transform="translate(${CW / 2},850)"><rect x="-400" y="-72" width="800" height="124" rx="20" fill="#000"/>${t(0, 10, us, "#fff", esc(c.url), { bold: true, anchor: "middle" })}</g>` +
      emo("1f449", CW / 2 - 460, 840, 100) + st(CW / 2, 1010, 38, "#fff", c.share, { anchor: "middle", sw: 6 }) + counter(n, total));
  }
};

// ============ meme: white caption band on top, full photo below ============
function memeFrame(ctx, bandLines, photo, k, dir, body) {
  // bandLines: [{text, size, fill, bold}] stacked; the band grows to fit, the photo fills the rest.
  let y = 60, parts = "";
  for (const b of bandLines) {
    const lines = wrap(b.text, Math.floor(880 / (b.size * 0.52)));
    lines.forEach((l) => { y += Math.round(b.size * 1.2); parts += t(M, y - Math.round(b.size * 0.25), b.size, b.fill || "#111", esc(l), { bold: b.bold !== false }); });
    y += b.gap || 14;
  }
  const band = Math.max(300, y + 30);
  return { band, svg: svg45(`<rect width="${CW}" height="${CH}" fill="#fff"/>` + pan(photo, k, dir, 1.12, [0, band, CW, CH - band]) + flag(ctx, CW - 100, 92, 90) + parts + body(band)) };
}
const meme = {
  cover(ctx, hook, total) {
    return memeFrame(ctx, [{ text: pov(ctx), size: 66 }], ctx.photoA, 0.4, 0, (band) => {
      const lines = wrap(hook, 20).slice(0, 4), mid = band + (CH - band) * 0.5;
      return mark(M, band + 36) + emo("1f633", CW - 170, band + 140, 170, -8) +
        lines.map((l, i) => st(CW / 2, mid + (i - (lines.length - 1) / 2) * 82, 70, "#fff", l, { anchor: "middle" })).join("") + swipeCue() + counter(1, total);
    }).svg;
  },
  point(ctx, s, idx, count, n, total) {
    const long = String(s.text).length > 200;
    return memeFrame(ctx, [{ text: s.title, size: 60 }, { text: s.text, size: long ? 31 : 35, fill: "#444", bold: false }], ctx.photoA, (idx + 1) / (count + 1), idx + 1, (band) => {
      const mid = band + (CH - band) * 0.55;
      return t(CW - M, band - 26, 30, "#888", `${idx + 1}/${count}`, { anchor: "end", bold: true }) +
        st(CW / 2, mid + 50, Math.min(220, (CH - band) * 0.6), ctx.pal.accent, `${idx + 1}`, { anchor: "middle" }) +
        emo(pointEmoji(idx), CW - 170, band + 120, 150, -10) + mark(M, band + 36) + counter(n, total);
    }).svg;
  },
  row(ctx, rows, idx, n, total) {
    const r = rows[idx], last = idx === rows.length - 1;
    const m = String(r.label).match(/^(Best today|Best|Second|Third|Lowest): (.+)$/);
    const base = m ? `${m[2]} (${m[1].toLowerCase()}) gives:` : `${String(r.label).replace(/:$/, "")}:`;
    const band = last && ctx.lastNote ? `${base.replace(/:$/, "")} (${ctx.lastNote}):` : base;
    return memeFrame(ctx, [{ text: band, size: last ? 58 : 70 }], ctx.photoA, 0.5, idx + 1, (b) => {
      const vs = fitSize(r.value, 920, 160, 0.62);
      return `<g transform="translate(${CW / 2},${b + (CH - b) * 0.55})">${st(0, 0, vs, last ? ctx.pal.accent : "#fff", r.value, { anchor: "middle" })}</g>` +
        emo(rowEmoji(idx, rows.length), CW - 170, b + 130, 150, -10) + mark(M, b + 36) + counter(n, total);
    }).svg;
  },
  insight(ctx, text, n, total) {
    return memeFrame(ctx, [{ text: isFr(ctx) ? "Franchement :" : "Real talk:", size: 44, fill: "#888" }, { text, size: 56 }], ctx.photoB || ctx.photoA, 0.7, 3, (band) =>
      emo("1f64c", CW / 2, band + (CH - band) * 0.5, Math.min(260, (CH - band) * 0.6)) + mark(M, band + 36) + counter(n, total)).svg;
  },
  cta(ctx, n, total) {
    const c = ctaOf(ctx);
    return memeFrame(ctx, [{ text: `${c.l1} ${c.l2}`, size: 76 }], ctx.photoB || ctx.photoA, 0.6, 2, (band) => {
      const mid = band + (CH - band) * 0.45;
      return sticker(ctx, M, band + 50, 1, true) + st(CW / 2, mid, c.url.length > 22 ? 60 : 84, "#fff", c.url, { anchor: "middle" }) +
        st(CW / 2, mid + 80, 44, ctx.pal.accent, c.sub || "Free · no sign-up", { anchor: "middle", sw: 7 }) +
        emo("1f449", M + 40, mid + 170, 90) + st(CW / 2 + 40, mid + 190, 38, "#fff", c.share.replace("Share with", "Tag"), { anchor: "middle", sw: 6 }) + counter(n, total);
    }).svg;
  }
};

// ============ news: TV breaking-news graphics over the photo ============
function chrome(ctx, head, sub, tickerText, n = 0, total = 0) {
  const hb = block(String(head).toUpperCase(), 940, [[50, 2], [42, 2], [36, 3]], 0.6);
  const barH = hb.lines.length * hb.lh + 36, y = CH - 60 - 60 - barH - 64;
  return `<g transform="translate(${M},60)"><rect width="250" height="70" fill="#d61f3a"/>${t(125, 49, 40, "#fff", "BREAKING", { bold: true, anchor: "middle", ls: 2 })}<rect x="250" width="290" height="70" fill="#fff"/>${t(270, 47, 32, "#111", "SENDFAIR NEWS", { bold: true })}</g>` +
    (ctx.noBadge ? "" : flag(ctx, M + 34, 176, 58) + st(M + 76, 188, 40, "#fff", (ctx.country || "").toUpperCase(), { sw: 7 })) +
    `<g transform="translate(${CW - M - 130},70)"><rect width="130" height="52" rx="8" fill="#000" opacity="0.6"/><circle cx="28" cy="26" r="10" fill="#ff3b3b"/>${t(80, 37, 28, "#fff", "LIVE", { bold: true, anchor: "middle" })}</g>` +
    `<rect x="0" y="${y}" width="${CW}" height="${barH}" fill="#d61f3a"/>` + hb.lines.map((l, i) => t(M, y + 22 + hb.size * 0.85 + i * hb.lh, hb.size, "#fff", esc(l), { bold: true })).join("") +
    `<rect x="0" y="${y + barH}" width="${CW}" height="64" fill="#fff"/>${t(M, y + barH + 43, 30, "#111", esc(sub), { bold: true })}${total ? t(CW - M, y + barH + 43, 30, "#d61f3a", `${n}/${total}`, { bold: true, anchor: "end" }) : ""}` +
    `<rect x="0" y="${y + barH + 64}" width="${CW}" height="60" fill="#111"/>${t(M, y + barH + 106, 32, "#ffd23f", esc(tickerText), { bold: true })}`;
}
const tick = (ctx) => (ctx.ticker || "").slice(0, 60);
const panel = (y, h, inner) => `<g transform="translate(${M},${y})"><rect x="8" y="10" width="${CW - 2 * M}" height="${h}" fill="#000" opacity="0.3"/><rect width="${CW - 2 * M}" height="${h}" fill="#fff"/><rect width="18" height="${h}" fill="#d61f3a"/>${inner}</g>`;
const news = {
  cover(ctx, hook, total) {
    return svg45(pan(ctx.photoA, 0.3, 0, 1.08, BOX) + chrome(ctx, hook, `sendfair.africa · swipe for the full story`, tick(ctx), 1, total) + sticker(ctx, M, 250, 1) +
      emo(topicEmoji(ctx), CW - 150, 300, 140, 8));
  },
  point(ctx, s, idx, count, n, total) {
    const tb = block(s.title, 860, [[54, 2], [46, 3]]);
    const bb = block(s.text, 860, [[36, 7], [32, 8], [29, 10]]);
    const h = 90 + tb.lines.length * tb.lh + 20 + bb.lines.length * bb.lh + 40;
    const inner = t(56, 64, 30, "#d61f3a", `STEP ${idx + 1} OF ${count}`, { bold: true, ls: 2 }) +
      tb.lines.map((l, i) => t(56, 90 + tb.size + i * tb.lh, tb.size, "#111", esc(l), { bold: true })).join("") +
      bb.lines.map((l, i) => t(56, 110 + tb.lines.length * tb.lh + bb.size + i * bb.lh, bb.size, "#333", esc(l))).join("");
    return svg45(pan(ctx.photoA, (idx + 1) / (count + 1), 1, 1.1, BOX) + panel(250, h, inner) + chrome(ctx, ctx.series || "", `Checked ${ctx.date} · sendfair.africa`, tick(ctx), n, total));
  },
  row(ctx, rows, idx, n, total) {
    const r = rows[idx], last = idx === rows.length - 1, vs = fitSize(r.value, 840, 130, 0.62);
    const inner = t(56, 90, 44, "#333", esc(r.label), { bold: true }) + t(56, 250, vs, last ? "#d61f3a" : "#111", esc(r.value), { bold: true }) + t(56, 330, 30, "#777", esc(last ? (ctx.lastNote || "") : `${idx + 1} of ${rows.length}`));
    return svg45(pan(ctx.photoA, 0.5, 1, 1.1, BOX) + panel(280, 380, inner) + chrome(ctx, ctx.series || "", `Checked ${ctx.date} · sendfair.africa`, tick(ctx), n, total));
  },
  insight(ctx, text, n, total) {
    const b = block(text, 860, [[50, 6], [44, 7], [38, 8]]);
    const inner = t(56, 64, 30, "#d61f3a", "ANALYSIS", { bold: true, ls: 2 }) + b.lines.map((l, i) => t(56, 90 + b.size + i * b.lh, b.size, "#111", esc(l), { bold: true })).join("");
    return svg45(pan(ctx.photoB || ctx.photoA, 0.7, 3, 1.1, BOX) + panel(280, 130 + b.lines.length * b.lh, inner) + chrome(ctx, ctx.series || "", `Checked ${ctx.date} · sendfair.africa`, tick(ctx), n, total));
  },
  cta(ctx, n, total) {
    const c = ctaOf(ctx);
    return svg45(pan(ctx.photoB || ctx.photoA, 0.6, 2, 1.1, BOX) +
      `<g transform="translate(${CW / 2},520)"><rect x="-440" y="-130" width="880" height="260" fill="#fff"/>${t(0, -20, fitSize(c.l1, 820, 64, 0.55), "#111", esc(c.l1), { bold: true, anchor: "middle" })}${t(0, 66, fitSize(c.l2, 820, 64, 0.55), "#d61f3a", esc(c.l2), { bold: true, anchor: "middle" })}</g>` +
      chrome(ctx, `Check yours free at ${c.url}`, c.share, tick(ctx), n, total) + sticker(ctx, M, 250, 1, true));
  }
};

// ============ scrapbook: a polaroid of the place and sticky notes over the blurred photo ============
const blur45 = (photo) => `<defs><filter id="bl" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="26"/></filter></defs>` + (photo ? `<image href="${photo}" x="-60" y="-60" width="${CW + 120}" height="${CH + 120}" preserveAspectRatio="xMidYMid slice" filter="url(#bl)"/>` : `<rect width="${CW}" height="${CH}" fill="#6b5a45"/>`) + `<rect width="${CW}" height="${CH}" fill="#2a1d10" opacity="0.28"/>`;
const place = (ctx) => (ctx.noBadge ? "Back home" : ctx.country || "Back home");
const ring = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="none" stroke="#d61f3a" stroke-width="8" transform="rotate(-6 ${x} ${y})"/>`;
const scrapbook = {
  cover(ctx, hook, total) {
    const lines = wrap(hook, 22).slice(0, 4);
    const inner = lines.map((l, i) => t(0, -((lines.length - 1) * 31) + i * 62 + 16, 48, "#222", esc(l), { bold: true, anchor: "middle" })).join("");
    return svg45(blur45(ctx.photoA) + polaroid(ctx, ctx.photoA, CW / 2, 120, 460, -4, 1, place(ctx)) +
      note(CW / 2 + 20, 1010, 860, Math.max(250, lines.length * 62 + 70), NOTE[0], 3, 1, inner) + sticker(ctx, M, 80, 1) +
      st(CW - M, CH - 50, 40, "#fff", "SWIPE", { anchor: "end", sw: 6 }) + emo("1f449", CW - M - 190, CH - 64, 60) + counter(1, total, false).replace(/x="[^"]+"/, `x="${M + 60}"`).replace('text-anchor="end"', 'text-anchor="start"'));
  },
  point(ctx, s, idx, count, n, total) {
    const tb = block(s.title, 760, [[52, 2], [44, 3]]);
    const bb = block(s.text, 780, [[38, 8], [35, 9], [32, 10], [29, 12]]);
    const h = 120 + tb.lines.length * tb.lh + 24 + bb.lines.length * bb.lh + 64;
    const top = -h / 2 + 70;
    const inner = t(-380, top + 10, 36, "#d61f3a", `${idx + 1}`, { bold: true }) + ring(-365, top - 2, 44, 36) +
      tb.lines.map((l, i) => t(-380, top + 70 + tb.size * 0.5 + i * tb.lh, tb.size, "#222", esc(l), { bold: true })).join("") +
      bb.lines.map((l, i) => t(-380, top + 90 + tb.lines.length * tb.lh + bb.size * 0.5 + i * bb.lh, bb.size, "#333", esc(l))).join("");
    const cy = Math.min(CH - h / 2 - 70, 360 + h / 2);
    return svg45(blur45(ctx.photoA) + polaroid(ctx, ctx.photoA, CW - 230, 60, 280, 6, 1, place(ctx)) +
      st(M, 200, 64, "#fff", `STEP ${idx + 1}`, { sw: 8 }) + t(M, 250, 32, "#fff", `of ${count}`, { bold: true, opacity: 0.9 }) +
      note(CW / 2 - 10, cy, 880, h, NOTE[idx % 4], idx % 2 ? 1.5 : -1.5, 1, inner) + emo(pointEmoji(idx), M + 40, cy - h / 2 - 10, 100, -12) + counter(n, total));
  },
  row(ctx, rows, idx, n, total) {
    const r = rows[idx], last = idx === rows.length - 1, vs = fitSize(r.value, 700, 110, 0.6);
    const inner = wrap(r.label, 26).slice(0, 2).map((l, j) => t(0, -110 + j * 52, 44, "#333", esc(l), { anchor: "middle", bold: true })).join("") +
      t(0, 60, vs, "#111", esc(r.value), { bold: true, anchor: "middle" }) + (last ? ring(0, 60 - vs * 0.35, Math.min(400, String(r.value).length * vs * 0.34 + 40), vs * 0.8) : "") +
      (last && ctx.lastNote ? wrap(ctx.lastNote, 40).slice(0, 2).map((l, j) => t(0, 170 + j * 40, 30, "#555", esc(l), { anchor: "middle" })).join("") : "");
    return svg45(blur45(ctx.photoA) + polaroid(ctx, ctx.photoA, CW / 2 - 200, 70, 340, -5, 1, place(ctx)) + emo(rowEmoji(idx, rows.length), CW - 200, 260, 150, 10) +
      note(CW / 2, 920, 860, 500, NOTE[idx % 4], idx % 2 ? 3 : -2, 1, inner) + counter(n, total));
  },
  insight(ctx, text, n, total) {
    const b = block(text, 760, [[50, 6], [44, 7], [38, 9]]);
    const inner = t(-380, -((b.lines.length) * b.lh) / 2 - 10, 32, "#d61f3a", "WHAT THIS MEANS", { bold: true, ls: 2 }) +
      b.lines.map((l, i) => t(-380, -((b.lines.length - 1) * b.lh) / 2 + 40 + i * b.lh, b.size, "#222", esc(l), { bold: true })).join("");
    return svg45(blur45(ctx.photoB || ctx.photoA) + polaroid(ctx, ctx.photoB || ctx.photoA, CW / 2 + 220, 60, 300, 5, 1, place(ctx)) +
      note(CW / 2, 860, 880, b.lines.length * b.lh + 160, NOTE[3], -2, 1, inner) + emo("1f64c", M + 60, 300, 130, -8) + counter(n, total));
  },
  cta(ctx, n, total) {
    const c = ctaOf(ctx), us = c.url.length > 22 ? 44 : 56;
    const inner = t(0, -90, fitSize(c.l1, 700, 60, 0.55), "#222", esc(c.l1), { bold: true, anchor: "middle" }) + t(0, -10, fitSize(c.l2, 700, 60, 0.55), "#c1121f", esc(c.l2), { bold: true, anchor: "middle" }) +
      t(0, 90, us, "#111", esc(c.url), { bold: true, anchor: "middle" }) + `<path d="M -260 115 Q 0 140 260 110" stroke="#c1121f" stroke-width="8" fill="none"/>` +
      (c.sub ? t(0, 175, 30, "#444", esc(c.sub), { anchor: "middle" }) : "");
    return svg45(blur45(ctx.photoB || ctx.photoA) + polaroid(ctx, ctx.photoB || ctx.photoA, CW / 2, 70, 400, 4, 1, isFr(ctx) ? "À bientôt au pays" : "See you back home") +
      note(CW / 2, 930, 860, 400, NOTE[2], -2, 1, inner) + st(CW / 2, 1220, 36, "#fff", c.share, { anchor: "middle", sw: 6 }) + sticker(ctx, M, 80, 1, true) + counter(n, total));
  }
};

export const CAROUSEL_LOOKS = { captions, meme, news, scrapbook };
