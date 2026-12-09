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
