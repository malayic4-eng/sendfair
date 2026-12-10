// Daily Reel looks (owner, 9 Dec 2026: "change the themes every day… create lively videos").
// Each look draws the same three moments as reel-design.mjs (hook, the numbers, call to action) with
// the same data, so the figures stay identical; only the presentation changes. Every frame keeps the
// country photo behind it (owner's rule, 21 Nov 2026). Ideas taken from what transfer brands run:
// app-screen visuals (phone), bold minimal posters (poster), explainer receipts (receipt) and a
// live ranking (leaderboard). "photo" is the original look in reel-design.mjs.
import { W, H, esc, t, fit, wrap, lineSpans, background, header, footer, providerLogo, darken, svg, M, FONT, ctaFor, sticker } from "./reel-design.mjs";

const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const pop = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.7 ? 0.6 + 0.6 * ease(x / 0.7) : 1.2 - 0.2 * ease((x - 0.7) / 0.3); };
const cta = (ctx) => ctaFor(ctx);
const share = (ctx) => ctx.building ? "Share with someone building back home" : "Share with someone who sends money home";
const lastNote = (ctx, i, n) => (i === n - 1 ? (ctx.lastNote || "the number that matters") : "");

// ---------- phone: the numbers arrive as chat messages on a phone screen ----------
const PX = 130, PY = 300, PW = W - 2 * PX, PH = 1340;
function phoneShell(ctx, inner) {
  return `<rect x="${PX - 22}" y="${PY - 22}" width="${PW + 44}" height="${PH + 44}" rx="86" fill="#0d0f16"/>
<rect x="${PX}" y="${PY}" width="${PW}" height="${PH}" rx="66" fill="#f4f1ea"/>
<clipPath id="scr"><rect x="${PX}" y="${PY}" width="${PW}" height="${PH}" rx="66"/></clipPath>
<g clip-path="url(#scr)"><rect x="${PX}" y="${PY}" width="${PW}" height="150" fill="${darken(ctx.pal.top)}"/>
<circle cx="${PX + 80}" cy="${PY + 88}" r="38" fill="#fff"/>${t(PX + 80, PY + 102, 36, darken(ctx.pal.top), "SF", { bold: true, anchor: "middle" })}
${t(PX + 140, PY + 84, 36, "#fff", "SendFair", { bold: true })}${t(PX + 140, PY + 122, 26, "#fff", `checked ${esc(ctx.date)}`, { opacity: 0.8 })}
${inner}</g><rect x="${W / 2 - 80}" y="${PY + 14}" width="160" height="14" rx="7" fill="#0d0f16" opacity="0.85"/>`;
}
function bubble(x, y, w, lines, o) {
  const lh = o.size + 12, h = lines.length * lh + 44 + (o.big ? o.big.size + 16 : 0);
  const bx = o.right ? x + w - o.width : x;
  const txt = lines.map((l, i) => t(bx + 32, y + 30 + o.size + i * lh, o.size, o.color, esc(l), { bold: !!o.bold })).join("");
  const big = o.big ? t(bx + 32, y + 30 + lines.length * lh + o.big.size, o.big.size, o.big.color, esc(o.big.text), { bold: true }) : "";
  return { h, s: `<g opacity="${o.op == null ? 1 : o.op}"><rect x="${bx}" y="${y}" width="${o.width}" height="${h}" rx="34" fill="${o.fill}"/>${txt}${big}</g>` };
}
function phoneChat(ctx, hook, rows, upto, shown, enter, extra = []) {
  const x = PX + 36, w = PW - 72;
  let y = PY + 190, out = "";
  const q = wrap(hook, 18);
  const b0 = bubble(x, y, w, q, { right: true, width: Math.min(w, 70 + Math.max(...q.map((l) => l.length)) * 28), size: 50, color: "#111", fill: ctx.pal.accent, bold: true });
  out += b0.s; y += b0.h + 26;
  const items = [];
  for (let i = 0; i <= upto && i < rows.length; i++) {
    const r = rows[i], active = i === upto;
    const val = active && shown != null ? shown : r.value;
    items.push({ lines: wrap(r.label, 24), val, active, i });
  }
  // Keep the newest messages on screen: drop the oldest when the chat would overflow.
  const height = (it) => it.lines.length * 52 + 44 + 102 + 22;
  while (items.length > 1 && y + items.reduce((s, it) => s + height(it), 0) + extra.length * 120 > PY + PH - 40) items.shift();
  for (const it of items) {
    const dy = it.active ? (1 - ease(enter)) * 60 : 0;
    const b = bubble(x, y + dy, w, it.lines, { width: w - 40, size: 40, color: "#3a3f55", fill: "#ffffff", op: it.active ? 0.3 + 0.7 * ease(enter) : 1, big: { size: 86, color: it.i === rows.length - 1 ? darken(ctx.pal.top) : "#111", text: it.val } });
    out += b.s; y += b.h + 22;
  }
  for (const e of extra) { const b = bubble(x, y, w, wrap(e.text, 20), { right: e.right, width: e.width || w - 60, size: 46, color: e.color || "#111", fill: e.fill, bold: true }); out += b.s; y += b.h + 22; }
  return out;
}
const phone = {
  hook(ctx, hook, tag, k) {
    const bg = background(ctx.pal, ctx.photoA, 1 + 0.06 * k, "dim");
    const words = String(hook).split(" "), n = Math.max(1, Math.ceil(words.length * Math.min(1, k * 1.6)));
    const typing = k < 0.62 ? `<g transform="translate(${PX + 36},${PY + 190 + 160})"><rect width="150" height="80" rx="40" fill="#fff"/>${[0, 1, 2].map((d) => `<circle cx="${40 + d * 35}" cy="40" r="10" fill="#9aa0b4" opacity="${0.4 + 0.6 * (((k * 10 + d) % 3) / 2)}"/>`).join("")}</g>` : "";
    return svg(bg.defs, bg.body + header(ctx, tag) + phoneShell(ctx, phoneChat(ctx, words.slice(0, n).join(" "), [], -1, null, 1) + typing) + sticker(ctx, M, 1440, k) + footer(ctx));
  },
  row(ctx, hook, rows, idx, shown, enter) {
    const bg = background(ctx.pal, ctx.photoA, 1.06, "dim");
    return svg(bg.defs, bg.body + header(ctx, "") + phoneShell(ctx, phoneChat(ctx, hook, rows, idx, shown, enter)) + footer(ctx));
  },
  cta(ctx, k) {
    const bg = background(ctx.pal, ctx.photoB || ctx.photoA, 1.04 - 0.04 * k, "dim");
    const c = cta(ctx);
    const chat = phoneChat(ctx, `${c.top} ${c.accent}`, [], -1, null, 1, [{ text: c.sub, fill: "#ffffff", color: "#3a3f55" }, { text: "sendfair.africa", fill: ctx.pal.accent, right: true, width: 520 }]);
    return svg(bg.defs, bg.body + header(ctx, "") + phoneShell(ctx, chat) + t(W / 2, PY + PH + 90, 34, "#fff", share(ctx), { bold: true, anchor: "middle" }) + footer(ctx));
  }
};

// ---------- receipt: a till receipt printing line by line, stamped at the end ----------
const RX = 120, RW = W - 2 * RX;
function zig(x, y, w, fill) { let p = `M${x},${y}`; for (let i = 0; i <= 24; i++) p += ` L${x + (w * i) / 24},${y + (i % 2 ? 22 : 0)}`; return `<path d="${p} L${x + w},${y - 2} L${x},${y - 2} Z" fill="${fill}"/>`; }
function receipt(ctx, hook, rows, upto, shown, k, stamp) {
  const top = 290 - (1 - ease(k)) * 900;
  const f = fit(hook, [{ chars: 20, max: 3, size: 66, lh: 76 }, { chars: 26, max: 4, size: 54, lh: 64 }, { chars: 32, max: 5, size: 44, lh: 54 }]);
  let y = top + 200, body = "";
  body += t(W / 2, top + 90, 34, "#6b7088", "SENDFAIR · PRICE CHECK", { bold: true, anchor: "middle", ls: 4 }) + t(W / 2, top + 140, 28, "#6b7088", esc(ctx.date) + (ctx.country && !ctx.noBadge ? " · " + esc(ctx.country) : ""), { anchor: "middle" });
  body += f.lines.map((l, i) => `<text x="${RX + 60}" y="${y + i * f.lh + f.size}" font-family="${FONT}" font-size="${f.size}" font-weight="700" fill="#111">${esc(l)}</text>`).join("");
  y += f.lines.length * f.lh + 50;
  const dash = (yy) => `<line x1="${RX + 50}" y1="${yy}" x2="${RX + RW - 50}" y2="${yy}" stroke="#9aa0b4" stroke-width="3" stroke-dasharray="12 10"/>`;
  body += dash(y); y += 30;
  for (let i = 0; i <= upto && i < rows.length; i++) {
    const r = rows[i], last = i === rows.length - 1, val = i === upto && shown != null ? shown : r.value;
    if (last && rows.length > 2) { body += `<line x1="${RX + 50}" y1="${y}" x2="${RX + RW - 50}" y2="${y}" stroke="#111" stroke-width="4"/><line x1="${RX + 50}" y1="${y + 10}" x2="${RX + RW - 50}" y2="${y + 10}" stroke="#111" stroke-width="4"/>`; y += 30; }
    const lab = wrap(r.label, last ? 22 : 26);
    body += lab.map((l, j) => t(RX + 60, y + 48 + j * 50, last ? 44 : 40, "#3a3f55", esc(l), { bold: last })).join("");
    y += lab.length * 50 + 14;
    body += t(RX + RW - 60, y + 66, last ? 96 : 70, last ? darken(ctx.pal.top) : "#111", esc(val), { bold: true, anchor: "end" });
    y += last ? 120 : 96;
  }
  const bottom = Math.max(y + 40, top + 560);
  const paper = `<rect x="${RX + 14}" y="${top + 16}" width="${RW}" height="${bottom - top}" fill="#000" opacity="0.3"/><rect x="${RX}" y="${top}" width="${RW}" height="${bottom - top}" fill="#fffdf6"/>${zig(RX, bottom, RW, "#fffdf6")}`;
  const st = stamp ? `<g transform="translate(${W - RX - 200},${bottom + 70}) rotate(-8) scale(${0.8 * pop(stamp)})" opacity="0.95"><rect x="-250" y="-72" width="500" height="144" rx="20" fill="#fffdf6"/><rect x="-240" y="-62" width="480" height="124" rx="18" fill="none" stroke="#d61f3a" stroke-width="10"/>${t(0, 16, 44, "#d61f3a", "SENDFAIR CHECK", { bold: true, anchor: "middle", ls: 2 })}</g>` : "";
  return paper + body + st;
}
const receiptTheme = {
  hook(ctx, hook, tag, k) { const bg = background(ctx.pal, ctx.photoA, 1 + 0.06 * k, "dim"); return svg(bg.defs, bg.body + header(ctx, tag) + receipt(ctx, hook, [], -1, null, Math.min(1, k * 1.8), 0) + sticker(ctx, M, 1380, k) + footer(ctx)); },
  row(ctx, hook, rows, idx, shown, enter) { const bg = background(ctx.pal, ctx.photoA, 1.06, "dim"); return svg(bg.defs, bg.body + header(ctx, "") + receipt(ctx, hook, rows, idx, shown, 1, idx === rows.length - 1 ? enter : 0) + footer(ctx)); },
  cta(ctx, k) {
    const bg = background(ctx.pal, ctx.photoB || ctx.photoA, 1.04 - 0.04 * k);
    const c = cta(ctx), pw = W - 2 * M;
    return svg(bg.defs, bg.body + header(ctx, "") + `<g transform="translate(${W / 2},620) rotate(-4)"><rect x="-330" y="-190" width="660" height="380" fill="#fffdf6"/>${zig(-330, 190, 660, "#fffdf6")}${t(0, -100, 30, "#6b7088", "YOUR OWN RECEIPT", { bold: true, anchor: "middle", ls: 4 })}${t(0, 0, Math.min(64, Math.floor(1150 / Math.max(c.top.length, c.accent.length))), "#111", esc(c.top), { bold: true, anchor: "middle" })}${t(0, 84, Math.min(64, Math.floor(1150 / Math.max(c.top.length, c.accent.length))), darken(ctx.pal.top), esc(c.accent), { bold: true, anchor: "middle" })}</g>` +
      t(M, 1300, 42, "#fff", esc(c.sub), { anchor: "start" }) + `<g transform="translate(${M},1360)"><rect width="${pw}" height="128" rx="64" fill="${ctx.pal.accent}"/>${t(pw / 2, 84, 56, "#111", "sendfair.africa", { bold: true, anchor: "middle" })}</g>` + t(M, 1580, 34, "#fff", share(ctx), { bold: true }) + footer(ctx));
  }
};

// ---------- poster: one huge word or figure at a time, bold and minimal ----------
const poster = {
  hook(ctx, hook, tag, k) {
    const bg = background(ctx.pal, ctx.photoA, 1 + 0.1 * k);
    const words = String(hook).split(" ");
    const n = Math.max(1, Math.ceil(words.length * Math.min(1, k * 1.5)));
    // Size from the whole headline so the words don't jump as they appear; never drop a line.
    const all = wrap(String(hook), 13), size = all.length > 5 ? 92 : all.length > 4 ? 104 : 124;
    const lines = wrap(words.slice(0, n).join(" "), 13);
    const y0 = 1500 - (lines.length - 1) * (size + 6);
    const band = `<rect x="-40" y="${y0 - size - 60}" width="${W + 80}" height="${(lines.length) * (size + 6) + 120}" fill="${ctx.pal.bottom}" opacity="0.78" transform="rotate(-3 ${W / 2} ${y0})"/>`;
    const txt = lines.map((l, i) => `<text x="${M}" y="${y0 + i * (size + 6)}" font-family="${FONT}" font-size="${size}" font-weight="700" letter-spacing="-2">${lineSpans(l.toUpperCase(), ctx.pal.accent)}</text>`).join("");
    return svg(bg.defs, bg.body + header(ctx, tag) + sticker(ctx, M, 330, k) + band + txt + footer(ctx));
  },
  row(ctx, hook, rows, idx, shown, enter) {
    const bg = background(ctx.pal, ctx.photoA, 1.05 + 0.02 * idx, "dim");
    const r = rows[idx], last = idx === rows.length - 1;
    const s = pop(enter), val = String(shown != null ? shown : r.value);
    const size = val.length > 12 ? 118 : val.length > 9 ? 148 : val.length > 6 ? 180 : 210;
    const label = wrap(r.label, 20).map((l, i) => t(W / 2, 640 + i * 66, 56, "#fff", esc(l), { bold: true, anchor: "middle" })).join("");
    const logo = providerLogo(ctx, r.label);
    const lg = logo ? `<g transform="translate(${W / 2 - 70},420)"><rect width="140" height="140" rx="36" fill="#fff"/><image href="${logo}" x="16" y="16" width="108" height="108"/></g>` : "";
    const num = `<g transform="translate(${W / 2},1050) scale(${s})"><rect x="${-W / 2 + M - 10}" y="-${size}" width="${W - 2 * M + 20}" height="${size * 1.45}" rx="40" fill="${last ? ctx.pal.accent : "#ffffff"}"/>${t(0, size * 0.18, size, last ? "#111" : darken(ctx.pal.top), esc(val), { bold: true, anchor: "middle", ls: -2 })}</g>`;
    const note = lastNote(ctx, idx, rows.length) ? t(W / 2, 1330, 42, ctx.pal.accent, esc(lastNote(ctx, idx, rows.length)), { bold: true, anchor: "middle" }) : "";
    const dots = rows.map((_, i) => `<rect x="${W / 2 - rows.length * 30 + i * 60}" y="1440" width="${i === idx ? 44 : 20}" height="20" rx="10" fill="${i <= idx ? ctx.pal.accent : "#fff"}" opacity="${i <= idx ? 1 : 0.4}"/>`).join("");
    return svg(bg.defs, bg.body + header(ctx, "") + lg + label + num + note + dots + footer(ctx));
  },
  cta(ctx, k) {
    const bg = background(ctx.pal, ctx.photoB || ctx.photoA, 1.08 - 0.06 * k);
    const c = cta(ctx), pw = W - 2 * M;
    return svg(bg.defs, bg.body + header(ctx, "") + `<rect x="-40" y="980" width="${W + 80}" height="380" fill="${ctx.pal.bottom}" opacity="0.8" transform="rotate(-3 ${W / 2} 1170)"/>` +
      (() => { const fs = Math.min(104, Math.floor(1420 / Math.max(c.top.length, c.accent.length, 10))); return `<text x="${M}" y="1130" font-family="${FONT}" font-size="${fs}" font-weight="700" fill="#fff" letter-spacing="-2">${esc(c.top.toUpperCase())}</text><text x="${M}" y="1250" font-family="${FONT}" font-size="${fs}" font-weight="700" fill="${ctx.pal.accent}" letter-spacing="-2">${esc(c.accent.toUpperCase())}</text>`; })() +
      `<g transform="translate(${M},1420)"><rect width="${pw}" height="128" rx="64" fill="#ffffff"/>${t(pw / 2, 84, 56, darken(ctx.pal.top), "sendfair.africa", { bold: true, anchor: "middle" })}</g>` + t(M, 1630, 34, "#fff", share(ctx), { bold: true }) + footer(ctx));
  }
};

// ---------- leaderboard: a live ranking with bars that race out ----------
const amount = (v) => { const m = String(v).replace(/,/g, "").match(/(-?\d+(?:\.\d+)?)\s*([MKk])?/); if (!m) return null; return +m[1] * (m[2] === "M" ? 1e6 : /k/i.test(m[2] || "") ? 1e3 : 1); };
const unit = (v) => (String(v).match(/^[^\d-]*/) || [""])[0].trim();
function barRows(rows) {
  // Bars only for rows in the same unit as the first (e.g. all KES); the rest (a %, "Extra") become callouts.
  const u = unit(rows[0] && rows[0].value);
  return rows.map((r, i) => ({ ...r, i, bar: unit(r.value) === u && !/^(extra|difference|gap)/i.test(r.label) && amount(r.value) != null && !String(r.value).includes("%") }));
}
function ticker(ctx, k = 1) {
  const label = ctx.building ? "TODAY'S PRICES" : "LIVE RANKING · TODAY";
  const w = (label.length * 20 + 110) * ease(k);
  return `<g transform="translate(${M},300)"><rect width="${w}" height="70" rx="12" fill="#d61f3a"/>${k > 0.4 ? `<circle cx="36" cy="35" r="11" fill="#fff"/>${t(62, 47, 32, "#fff", label, { bold: true, ls: 2 })}` : ""}</g>`;
}
function board(ctx, rows, upto, shown, enter) {
  const br = barRows(rows), bars = br.filter((r) => r.bar);
  const max = Math.max(...bars.map((r) => amount(r.value)), 1), min = Math.min(...bars.map((r) => amount(r.value)));
  // Stretch differences so close values still look different (bars start at 55% of the width).
  const frac = (v) => (max === min ? 1 : 0.55 + 0.45 * (v - min) / (max - min));
  let y = 620, out = "";
  for (const r of br) {
    if (r.i > upto) break;
    const active = r.i === upto, val = active && shown != null ? shown : r.value, e = active ? ease(enter) : 1;
    if (r.bar) {
      const full = (W - 2 * M) * frac(amount(r.value)), w = Math.max(80, full * e);
      // Highlight the winner on transfer Reels ("Best: …"), otherwise the row being added.
      const first = /^best/i.test(r.label) || (!br.some((x) => /^best/i.test(x.label)) && active);
      out += t(M, y, 42, "#fff", esc(r.label), { bold: first }) +
        `<rect x="${M}" y="${y + 22}" width="${w}" height="110" rx="22" fill="${first ? ctx.pal.accent : "#ffffff"}" fill-opacity="${first ? 1 : 0.9}"/>` +
        t(M + w - 30, y + 98, 54, first ? "#111" : darken(ctx.pal.top), esc(val), { bold: true, anchor: "end" });
      y += 196;
    } else {
      const s = active ? pop(enter) : 1;
      out += `<g transform="translate(${W / 2},${y + 110}) scale(${s})"><rect x="${-(W - 2 * M) / 2}" y="-100" width="${W - 2 * M}" height="210" rx="40" fill="#fff"/>${t(0, -30, 38, "#3a3f55", esc(r.label), { bold: true, anchor: "middle" })}${t(0, 70, 96, darken(ctx.pal.top), esc(val), { bold: true, anchor: "middle" })}</g>`;
      y += 260;
    }
  }
  return out;
}
const leaderboard = {
  usable: (rows) => barRows(rows).filter((r) => r.bar).length >= 2,
  hook(ctx, hook, tag, k) {
    const bg = background(ctx.pal, ctx.photoA, 1 + 0.07 * k);
    const f = fit(hook, [{ chars: 16, max: 3, size: 104, lh: 114 }, { chars: 20, max: 4, size: 88, lh: 98 }, { chars: 24, max: 5, size: 74, lh: 84 }]);
    const y0 = 1400 - (f.lines.length - 1) * f.lh;
    const box = `<rect x="${M - 30}" y="${y0 - f.size - 30}" width="${W - 2 * M + 60}" height="${f.lines.length * f.lh + 70}" rx="24" fill="#000" opacity="0.55"/>`;
    const lines = f.lines.map((l, i) => `<text x="${M}" y="${y0 + i * f.lh}" font-family="${FONT}" font-size="${f.size}" font-weight="700">${lineSpans(l, ctx.pal.accent)}</text>`).join("");
    return svg(bg.defs, bg.body + header(ctx, tag) + ticker(ctx, Math.min(1, k * 2)) + sticker(ctx, M, y0 - f.size - 150, k) + box + lines + footer(ctx));
  },
  row(ctx, hook, rows, idx, shown, enter) {
    const bg = background(ctx.pal, ctx.photoA, 1.06, "dim");
    const f = fit(hook, [{ chars: 30, max: 2, size: 48, lh: 58 }, { chars: 38, max: 3, size: 40, lh: 50 }]);
    const head = f.lines.map((l, i) => `<text x="${M}" y="${450 + i * f.lh}" font-family="${FONT}" font-size="${f.size}" font-weight="700">${lineSpans(l, ctx.pal.accent)}</text>`).join("");
    return svg(bg.defs, bg.body + header(ctx, "") + ticker(ctx) + head + board(ctx, rows, idx, shown, enter) + footer(ctx));
  },
  cta(ctx, k) {
    const bg = background(ctx.pal, ctx.photoB || ctx.photoA, 1.04 - 0.04 * k);
    const c = cta(ctx), pw = W - 2 * M;
    return svg(bg.defs, bg.body + header(ctx, "") + ticker(ctx) + t(M, 1180, Math.min(92, Math.floor(1780 / Math.max(c.top.length, c.accent.length))), "#fff", esc(c.top), { bold: true }) + t(M, 1290, Math.min(92, Math.floor(1780 / Math.max(c.top.length, c.accent.length))), ctx.pal.accent, esc(c.accent), { bold: true }) +
      t(M, 1380, 40, "#fff", esc(c.sub), { opacity: 0.9 }) + `<g transform="translate(${M},1450)"><rect width="${pw}" height="128" rx="64" fill="#d61f3a"/>${t(pw / 2, 84, 56, "#fff", "sendfair.africa", { bold: true, anchor: "middle" })}</g>` + t(M, 1660, 34, "#fff", share(ctx), { bold: true, opacity: 0.95 }) + footer(ctx));
  }
};

export const THEMES = { phone, receipt: receiptTheme, poster, leaderboard };
// One look per day in turn (schedule.reelThemes), never the same look two days running.
export function pickTheme(date, list, rows) {
  const names = (list && list.length ? list : ["photo", "phone", "receipt", "poster", "leaderboard"]).filter((n) => n === "photo" || THEMES[n]);
  const day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  for (let i = 0; i < names.length; i++) {
    const n = names[(day + i) % names.length];
    if (n === "leaderboard" && !leaderboard.usable(rows)) continue;
    return n;
  }
  return "photo";
}

// =====================================================================================
// Looks v2 (owner, 9 Dec 2026: "the themes almost look like the old one… be creative").
// None of these use the old dark wash, header bar, white cards or footer: each borrows a format
// people already scroll past every day. Photo stays full colour (no wash); text is outlined so it
// reads on any photo. Key content stays inside x 60–960, y 170–1580 (platform buttons and captions
// cover the right edge and the bottom). `motion: true` asks social-reel.mjs for moving holds
// (row/cta get t = 0…1 through the hold), so nothing sits still.
// =====================================================================================
import { asset } from "./reel-design.mjs";
const fitSize = (txt, maxW, max, k = 0.62) => Math.max(28, Math.min(max, Math.floor(maxW / (k * Math.max(1, String(txt).length)))));
const st = (x, y, size, fill, txt, o = {}) => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="700" fill="${fill}" stroke="${o.stroke || "#000"}" stroke-width="${o.sw != null ? o.sw : Math.max(6, size * 0.13)}" stroke-linejoin="round" paint-order="stroke"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.ls != null ? ` letter-spacing="${o.ls}"` : ""}${o.op != null ? ` opacity="${o.op}"` : ""}>${esc(txt)}</text>`;
const emo = (code, x, y, size, rot = 0, op = 1) => { const a = asset(`assets/emoji/${code}.svg`, "image/svg+xml"); return a ? `<image href="${a}" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" opacity="${op}" transform="translate(${x},${y}) rotate(${rot})"/>` : ""; };
// Full-colour photo with a slow pan (Ken Burns); each scene pans a different way.
function pan(photo, k, dir = 0, zoom = 1.16, box = [0, 0, W, H]) {
  const [bx, by, bw, bh] = box;
  if (!photo) return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#2b2b2b"/>`;
  const z = zoom + 0.08 * k, pw = bw * z, ph = bh * z;
  const dx = [-(pw - bw) * k, -(pw - bw) * (1 - k), -(pw - bw) / 2, -(pw - bw) / 2][dir % 4];
  const dy = [-(ph - bh) / 2, -(ph - bh) / 2, -(ph - bh) * k, -(ph - bh) * (1 - k)][dir % 4];
  return `<svg x="${bx}" y="${by}" width="${bw}" height="${bh}" viewBox="0 0 ${bw} ${bh}"><image href="${photo}" x="${dx}" y="${dy}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid slice"/></svg>`;
}
const shadeBottom = (from = 0.45) => `<defs><linearGradient id="sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="${from}" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sb)"/>`;
const mark = (x = M, y = 120, dark = false) => `<g transform="translate(${x},${y})"><rect width="300" height="56" rx="28" fill="${dark ? "#111" : "#fff"}" opacity="0.88"/>${t(150, 38, 28, dark ? "#fff" : "#111", "sendfair.africa", { bold: true, anchor: "middle" })}</g>`;
const plain = (body) => svg("", body);
// Country touches (owner, 9 Dec 2026: "customized to match the country"): the flag on every frame,
// the local word for the builder, the currency people say out loud, the wallet people actually
// use, and French for the French-speaking countries. Only words we are sure of; slang lives in
// reel-design.mjs STICKERS and needs a native speaker's OK.
const FUNDI = new Set(["kenya", "uganda", "tanzania"]);
const FRENCH = new Set(["senegal", "ivorycoast", "mali", "cameroon", "drc", "morocco"]);
const MONEY_WORD = { kenya: "shillings", uganda: "shillings", tanzania: "shillings", nigeria: "naira", ghana: "cedis", southafrica: "rand", zambia: "kwacha", ethiopia: "birr", egypt: "pounds", morocco: "dirhams", senegal: "CFA francs", ivorycoast: "CFA francs", mali: "CFA francs", cameroon: "CFA francs", drc: "dollars", rwanda: "francs", zimbabwe: "dollars" };
const MONEY_WORD_FR = { senegal: "francs CFA", ivorycoast: "francs CFA", mali: "francs CFA", cameroon: "francs CFA", drc: "dollars", morocco: "dirhams" };
const WALLET = { kenya: "M-Pesa", tanzania: "M-Pesa", uganda: "MTN MoMo", ghana: "MTN MoMo", rwanda: "MTN MoMo", zambia: "MTN MoMo", cameroon: "MTN MoMo" };
const isEA = (ctx) => FUNDI.has(ctx.cid);
const isFr = (ctx) => !ctx.noBadge && FRENCH.has(ctx.cid);
const flag = (ctx, x, y, size, rot = 0) => (ctx.noBadge ? "" : emo(`flag-${ctx.cid}`, x, y, size, rot));
// "POV" line for the meme look, written like people talk, in the country's words.
function pov(ctx) {
  const tp = ctx.template || "", c = ctx.cid;
  if (tp === "material") return "POV: you ask for today's cement and block prices back home";
  if (isFr(ctx)) {
    if (tp === "school-fees") return "POV : la rentrée arrive et tu es à l'étranger";
    if (tp === "wallet") return "POV : tu envoies sur mobile money et tu veux que chaque franc arrive";
    if (ctx.building) return "POV : tu es à l'étranger et le maçon annonce le prix de la maison…";
    return `POV : maman demande pourquoi moins de ${MONEY_WORD_FR[c] || "francs"} sont arrivés ce mois-ci`;
  }
  if (tp === "school-fees") return "POV: January school fees are coming and you're abroad";
  if (tp === "wallet") return `POV: you send to ${WALLET[c] || "mobile money"} and want every coin to land`;
  if (ctx.building) return `POV: you're abroad and the ${isEA(ctx) ? "fundi" : "builder"} says the house will cost…`;
  return `POV: Mum asks why fewer ${MONEY_WORD[c] || "notes"} arrived this month`;
}
const rowEmoji = (ctx, i, n) => (i === n - 1 ? (ctx.building ? "1f92f" : "1f4b8") : ["1f440", "1f633", "1f914"][i % 3]);

// ---------- captions: CapCut-style word-by-word captions over a moving full-colour photo ----------
function chunks(text, n = 3) { const w = String(text).split(" "), out = []; for (let i = 0; i < w.length; i += n) out.push(w.slice(i, i + n)); return out; }
function capLine(words, active, y, size, accent, sc = 1) {
  const lines = wrap(words.join(" "), 11);
  let idx = 0;
  return `<g transform="translate(${W / 2},${y}) scale(${sc})">` + lines.map((l, li) => {
    const ws = l.split(" ");
    const spans = ws.map((w) => { const on = idx++ === active; return `<tspan fill="${on ? accent : "#fff"}">${esc(w.toUpperCase())}</tspan>`; }).join(" ");
    return `<text x="0" y="${(li - (lines.length - 1) / 2) * size * 1.08}" font-family="${FONT}" font-size="${size}" font-weight="700" stroke="#000" stroke-width="${size * 0.14}" stroke-linejoin="round" paint-order="stroke" text-anchor="middle">${spans}</text>`;
  }).join("") + `</g>`;
}
const captions = {
  motion: true,
  // The cover (grid thumbnail) shows the whole headline, not just the last caption chunk.
  cover(ctx, hook, tag) {
    const lines = wrap(String(hook).toUpperCase(), 13).slice(0, 5), size = lines.length > 4 ? 96 : 112;
    return plain(pan(ctx.photoA, 0.5, 0) + shadeBottom(0.4) + mark() + flag(ctx, M + 350, 148, 80) + sticker(ctx, M, 220, 1) +
      lines.map((l, i) => st(W / 2, 1000 + (i - (lines.length - 1) / 2) * size * 1.08, size, i === lines.length - 1 ? ctx.pal.accent : "#fff", l, { anchor: "middle" })).join("") + emo("1f633", W - 190, 700, 150, -10));
  },
  hook(ctx, hook, tag, k) {
    const cs = chunks(hook, 3), pos = Math.min(cs.length - 1e-6, k * cs.length * 1.05);
    const ci = Math.floor(pos), local = pos - ci, words = cs[ci];
    const active = Math.min(words.length - 1, Math.floor(local * words.length));
    const size = fitSize(words.join(" ").toUpperCase(), 1500, 132, 0.66);
    return plain(pan(ctx.photoA, k, 0) + shadeBottom(0.5) + mark() + flag(ctx, M + 350, 148, 80) + sticker(ctx, M, 220, k) +
      capLine(words, active, 1000, size, ctx.pal.accent, pop(Math.min(1, local * 3))) + emo("1f633", W - 190, 760, 150, -10 + 20 * k));
  },
  row(ctx, hook, rows, idx, shown, enter, h = 1) {
    const r = rows[idx], val = String(shown != null ? shown : r.value), last = idx === rows.length - 1;
    const logo = providerLogo(ctx, r.label);
    const vs = fitSize(val, 920, 180, 0.62);
    return plain(pan(ctx.photoA, Math.min(1, 0.3 * idx + 0.3 * h), idx + 1, 1.2 + 0.05 * idx) + shadeBottom(0.35) + mark() + flag(ctx, M + 350, 148, 80) +
      (logo ? `<g transform="translate(${W / 2 - 60},560)"><rect width="120" height="120" rx="30" fill="#fff"/><image href="${logo}" x="14" y="14" width="92" height="92"/></g>` : "") +
      wrap(r.label.toUpperCase(), 16).map((l, i) => st(W / 2, 770 + i * 92, 84, "#fff", l, { anchor: "middle" })).join("") +
      `<g transform="translate(${W / 2},1010) scale(${pop(enter)}) rotate(${last ? -3 : 0})">${st(0, 0, vs, last ? ctx.pal.accent : "#fff", val, { anchor: "middle" })}</g>` +
      emo(rowEmoji(ctx, idx, rows.length), W - 170, 1150 + 20 * Math.sin(h * 6), 140, -12 + 24 * h) +
      (last && ctx.lastNote ? st(W / 2, 1140, 44, "#fff", ctx.lastNote, { anchor: "middle" }) : ""));
  },
  cta(ctx, k, h = 1) {
    const c = cta(ctx), words = `${c.top} ${c.accent}`.split(" ");
    const n = Math.max(1, Math.ceil(words.length * Math.min(1, k * 2.2)));
    const size = fitSize(words.join(" ").toUpperCase(), 1900, 108, 0.66);
    return plain(pan(ctx.photoB || ctx.photoA, h, 2) + shadeBottom(0.4) + mark() + flag(ctx, M + 350, 148, 80) +
      sticker(ctx, M, 240, Math.min(1, h * 3), true) + capLine(words.slice(0, n), n - 1, 760, size, ctx.pal.accent) +
      `<g transform="translate(${W / 2},1080) scale(${pop(Math.min(1, h * 2))})"><rect x="-330" y="-70" width="660" height="120" rx="20" fill="#000"/>${t(0, 14, 58, "#fff", "sendfair.africa", { bold: true, anchor: "middle" })}</g>` +
      emo("1f449", W / 2 - 400, 1070, 110, 0) + st(W / 2, 1230, 40, "#fff", share(ctx), { anchor: "middle" }));
  }
};

// ---------- meme: white caption band on top ("POV: …"), full photo below ----------
const BAND = 560;
function memeFrame(ctx, bandText, photo, k, dir, body, bandSize = 72) {
  const lines = wrap(bandText, Math.floor(1450 / bandSize)).slice(0, 5);
  const y0 = BAND / 2 - ((lines.length - 1) * bandSize * 1.18) / 2 + bandSize * 0.35;
  return plain(`<rect width="${W}" height="${H}" fill="#fff"/>` + pan(photo, k, dir, 1.12, [0, BAND, W, H - BAND]) + flag(ctx, W - 110, 120, 96) +
    lines.map((l, i) => t(M, y0 + i * bandSize * 1.18, bandSize, "#111", esc(l), { bold: true })).join("") + body);
}
const meme = {
  motion: true,
  hook(ctx, hook, tag, k) {
    const words = String(hook).split(" "), n = Math.max(1, Math.ceil(words.length * Math.min(1, k * 1.6)));
    const lines = wrap(words.slice(0, n).join(" "), 20);
    return memeFrame(ctx, pov(ctx), ctx.photoA, k, 0,
      lines.map((l, i) => st(W / 2, 1000 + i * 84 - (lines.length - 1) * 42, 72, "#fff", l, { anchor: "middle" })).join("") +
      emo("1f633", W - 200, BAND + 170, 190 * pop(Math.min(1, k * 2)), -8) + mark(M, BAND + 40));
  },
  row(ctx, hook, rows, idx, shown, enter, h = 1) {
    const r = rows[idx], val = String(shown != null ? shown : r.value), last = idx === rows.length - 1;
    // Read like a sentence: "Taptap Send (best) gives:", "Economy finish costs:".
    const m = String(r.label).match(/^(Best|Second|Third|Lowest): (.+)$/);
    const base = m ? `${m[2]} (${m[1].toLowerCase()}) gives:` : ctx.template === "house" ? `${r.label} finish costs:` : `${String(r.label).replace(/:$/, "")}:`;
    const band = last && ctx.lastNote ? `${base.replace(/:$/, "")} (${ctx.lastNote}):` : base;
    const vs = fitSize(val, 920, 170, 0.62);
    return memeFrame(ctx, band, ctx.photoA, Math.min(1, 0.25 * idx + 0.25 * h), idx + 1,
      `<g transform="translate(${W / 2},1040) scale(${pop(enter)})">${st(0, 0, vs, last ? ctx.pal.accent : "#fff", val, { anchor: "middle" })}</g>` +
      emo(rowEmoji(ctx, idx, rows.length), W - 190, BAND + 180, 170, -10 + 20 * h) +
      t(W - M, BAND - 36, 30, "#888", `${idx + 1}/${rows.length}`, { anchor: "end", bold: true }) + mark(M, BAND + 40), last ? 70 : 96);
  },
  cta(ctx, k, h = 1) {
    const c = cta(ctx);
    return memeFrame(ctx, `${c.top} ${c.accent}`, ctx.photoB || ctx.photoA, h, 2,
      sticker(ctx, M, BAND + 130, Math.min(1, h * 3), true) + st(W / 2, 930, 92, "#fff", "sendfair.africa", { anchor: "middle" }) + st(W / 2, 1020, 46, ctx.pal.accent, "Free · no sign-up", { anchor: "middle" }) +
      emo("1f449", W / 2 - 330, 1065 + 10 * Math.sin(h * 8), 110) + st(W / 2 + 40, 1100, 40, "#fff", share(ctx).replace("Share with", "Tag"), { anchor: "middle" }), 76);
  }
};

// ---------- news: TV breaking-news graphics over a live-looking photo ----------
function newsChrome(ctx, k, head, sub, tickerText, tick) {
  const hs = fit(head, [{ chars: 26, max: 2, size: 54, lh: 62 }, { chars: 32, max: 2, size: 46, lh: 54 }, { chars: 40, max: 3, size: 38, lh: 44 }]);
  // Facebook lays its caption over roughly the bottom 30% of a Reel in the feed, so everything ends by y≈1330.
  const barH = hs.lines.length * hs.lh + 40, y = 1330 - barH - 70 - 60;
  const tw = Math.max(1, tickerText.length * 22);
  const tx = -((tick * 900) % tw);
  return `<g transform="translate(${M},130)"><rect width="250" height="70" fill="#d61f3a"/>${t(125, 49, 40, "#fff", "BREAKING", { bold: true, anchor: "middle", ls: 2 })}<rect x="250" width="290" height="70" fill="#fff"/>${t(270, 47, 32, "#111", "SENDFAIR NEWS", { bold: true })}</g>` +
    (ctx.noBadge ? "" : flag(ctx, M + 34, 246, 58) + st(M + 76, 258, 40, "#fff", (ctx.country || "").toUpperCase(), { sw: 7 })) +
    `<g transform="translate(${W - M - 130},140)"><rect width="130" height="52" rx="8" fill="#000" opacity="0.6"/><circle cx="28" cy="26" r="10" fill="#ff3b3b" opacity="${0.4 + 0.6 * Math.abs(Math.sin(k * 9))}"/>${t(80, 37, 28, "#fff", "LIVE", { bold: true, anchor: "middle" })}</g>` +
    `<rect x="0" y="${y}" width="${W}" height="${barH}" fill="#d61f3a"/>` + hs.lines.map((l, i) => t(M, y + 28 + hs.size * 0.85 + i * hs.lh, hs.size, "#fff", esc(l.toUpperCase()), { bold: true })).join("") +
    `<rect x="0" y="${y + barH}" width="${W}" height="70" fill="#fff"/>${t(M, y + barH + 47, 32, "#111", esc(sub), { bold: true })}` +
    `<rect x="0" y="${y + barH + 70}" width="${W}" height="60" fill="#111"/><svg x="0" y="${y + barH + 70}" width="${W}" height="60"><text x="${tx}" y="42" font-family="${FONT}" font-size="34" font-weight="700" fill="#ffd23f">${esc(tickerText + "   ·   " + tickerText + "   ·   " + tickerText)}</text></svg>`;
}
const tickerFor = (rows) => rows.map((r) => `${r.label.toUpperCase()}: ${r.value}`).join("   ·   ");
const news = {
  motion: true,
  hook(ctx, hook, tag, k) {
    return plain(pan(ctx.photoA, k, 0, 1.1) + newsChrome(ctx, k, hook, `Checked ${ctx.date} · sendfair.africa`, ctx.ticker || "", k * 0.6) + sticker(ctx, M, 310, k));
  },
  row(ctx, hook, rows, idx, shown, enter, h = 1) {
    const r = rows[idx], val = String(shown != null ? shown : r.value), last = idx === rows.length - 1;
    const e = ease(enter), x = -W + (W + M) * e;
    const vs = fitSize(val, 840, 130, 0.62);
    const box = `<g transform="translate(${x},380)"><rect width="${W - 2 * M}" height="380" fill="#fff"/><rect width="18" height="380" fill="#d61f3a"/>${t(56, 90, 46, "#333", esc(r.label), { bold: true })}${t(56, 250, vs, last ? "#d61f3a" : "#111", esc(val), { bold: true })}${t(56, 330, 30, "#777", esc(last ? (ctx.lastNote || "") : `${idx + 1} of ${rows.length}`))}</g>`;
    return plain(pan(ctx.photoA, Math.min(1, 0.2 * idx + 0.2 * h), 1, 1.1) + box + newsChrome(ctx, h, hook, `Checked ${ctx.date} · sendfair.africa`, tickerFor(rows), 0.6 + idx * 0.5 + h * 0.5));
  },
  cta(ctx, k, h = 1) {
    const c = cta(ctx);
    return plain(pan(ctx.photoB || ctx.photoA, h, 2, 1.1) + `<g transform="translate(${W / 2},600) scale(${pop(Math.min(1, k * 1.5))})"><rect x="-430" y="-120" width="860" height="240" fill="#fff"/>${t(0, -14, 58, "#111", esc(c.top), { bold: true, anchor: "middle" })}${t(0, 66, 58, "#d61f3a", esc(c.accent), { bold: true, anchor: "middle" })}</g>` +
      newsChrome(ctx, h, "Check yours free at sendfair.africa", share(ctx), ctx.ticker || "", 2 + h) + sticker(ctx, M, 330, Math.min(1, h * 3), true));
  }
};

// ---------- scrapbook: a polaroid of the place with sticky notes, over the blurred photo ----------
const NOTE = ["#ffe066", "#ffadc6", "#9fe3ff", "#b9f5a5"];
function blurBg(photo) { return `<defs><filter id="bl" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="28"/></filter></defs>` + (photo ? `<image href="${photo}" x="-60" y="-60" width="${W + 120}" height="${H + 120}" preserveAspectRatio="xMidYMid slice" filter="url(#bl)"/>` : `<rect width="${W}" height="${H}" fill="#6b5a45"/>`) + `<rect width="${W}" height="${H}" fill="#2a1d10" opacity="0.28"/>`; }
function polaroid(ctx, photo, x, y, w, rot, k, caption) {
  const ph = w * 1.02, hgt = ph + 150;
  const tape = (tx, r) => `<rect x="${tx}" y="-26" width="150" height="52" fill="#f3e9c8" opacity="0.85" transform="rotate(${r} ${tx + 75} 0)"/>`;
  return `<g transform="translate(${x},${y}) rotate(${rot}) scale(${0.85 + 0.15 * ease(k)})"><rect x="${-w / 2 - 34 + 10}" y="${-34 + 14}" width="${w + 68}" height="${hgt}" fill="#000" opacity="0.3"/><rect x="${-w / 2 - 34}" y="-34" width="${w + 68}" height="${hgt}" fill="#fdfcf8"/>` +
    pan(photo, k, 0, 1.25, [-w / 2, 0, w, ph]) + t(0, ph + 82, 46, "#333", esc(caption), { anchor: "middle", bold: true }) + tape(-w / 2 - 60, -18) + tape(w / 2 - 90, 16) + (ctx.noBadge ? "" : emo(`flag-${ctx.cid}`, w / 2 - 50, 60, Math.min(110, w * 0.2), 12)) + `</g>`;
}
function note(x, y, w, hgt, color, rot, s, inner) {
  return `<g transform="translate(${x},${y}) rotate(${rot}) scale(${s})"><rect x="${-w / 2 + 8}" y="${-hgt / 2 + 12}" width="${w}" height="${hgt}" fill="#000" opacity="0.25"/><rect x="${-w / 2}" y="${-hgt / 2}" width="${w}" height="${hgt}" fill="${color}"/><rect x="${-w / 2}" y="${-hgt / 2}" width="${w}" height="34" fill="#000" opacity="0.06"/>${inner}</g>`;
}
const scrapbook = {
  motion: true,
  hook(ctx, hook, tag, k) {
    const cap = ctx.noBadge ? "Back home" : (ctx.country || "Back home");
    const lines = wrap(hook, 20).slice(0, 5);
    const inner = lines.map((l, i) => t(0, -((lines.length - 1) * 33) + i * 66 + 18, 50, "#222", esc(l), { bold: true, anchor: "middle" })).join("");
    return plain(blurBg(ctx.photoA) + polaroid(ctx, ctx.photoA, W / 2, 200, 560, -4 + 3 * k, k, cap) +
      note(W / 2 + 20, 1130, 820, Math.max(280, lines.length * 66 + 80), NOTE[0], 3, pop(Math.min(1, k * 1.8)), inner) + sticker(ctx, M, 150, k));
  },
  row(ctx, hook, rows, idx, shown, enter, h = 1) {
    const cap = ctx.noBadge ? "Back home" : (ctx.country || "Back home");
    const pos = [[300, 830], [780, 860], [300, 1130], [780, 1160]];
    let notes = "";
    rows.forEach((r, i) => {
      if (i > idx) return;
      const [x, y] = pos[i % 4], val = String(i === idx && shown != null ? shown : r.value), last = i === rows.length - 1;
      const vs = fitSize(val, 380, 64, 0.6);
      const ring = last && i === idx ? `<ellipse cx="0" cy="44" rx="${Math.min(220, val.length * vs * 0.36 + 30)}" ry="${vs * 0.85}" fill="none" stroke="#d61f3a" stroke-width="7" stroke-dasharray="${1400 * ease(h)} 1400" transform="rotate(-4)"/>` : "";
      const inner = wrap(r.label, 18).slice(0, 2).map((l, j) => t(0, -72 + j * 44, 38, "#333", esc(l), { anchor: "middle", bold: true })).join("") + t(0, 60, vs, "#111", esc(val), { bold: true, anchor: "middle" }) + ring;
      notes += note(x, y, 440, 270, NOTE[i % 4], i % 2 ? 4 : -3, i === idx ? pop(enter) : 1, inner);
    });
    return plain(blurBg(ctx.photoA) + polaroid(ctx, ctx.photoA, W / 2, 150, 380, -5 + h * 2, 1, cap) + notes + mark(M, 1300, true));
  },
  cta(ctx, k, h = 1) {
    const c = cta(ctx);
    const inner = t(0, -80, fitSize(c.top, 640, 60, 0.6), "#222", esc(c.top), { bold: true, anchor: "middle" }) + t(0, 0, fitSize(c.accent, 640, 60, 0.6), "#c1121f", esc(c.accent), { bold: true, anchor: "middle" }) +
      t(0, 110, 56, "#111", "sendfair.africa", { bold: true, anchor: "middle" }) + `<path d="M -230 135 Q 0 ${150 + 10 * h} 230 130" stroke="#c1121f" stroke-width="8" fill="none" stroke-dasharray="${600 * ease(h)} 600"/>`;
    return plain(blurBg(ctx.photoB || ctx.photoA) + polaroid(ctx, ctx.photoB || ctx.photoA, W / 2, 170, 460, 4, 1, "See you back home") +
      note(W / 2, 1060, 820, 380, NOTE[2], -2, pop(Math.min(1, k * 1.6)), inner) + t(W / 2, 1310, 38, "#fff", esc(share(ctx)), { bold: true, anchor: "middle" }) + sticker(ctx, M, 150, Math.min(1, h * 3), true));
  }
};

Object.assign(THEMES, { captions, meme, news, scrapbook });

// Shared with scripts/carousel-themes.mjs (the service carousels use the same looks).
export { st, emo, pan, fitSize, NOTE, note, polaroid, pop, ease, isFr, isEA, WALLET };
