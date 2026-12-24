// Free weekly rate email: the pure parts, kept apart from alert.js so they can be tested offline.
//   weekKey(now)                 -> "2026-W52" (ISO week, UTC)
//   weeklyDue(now)               -> true on Monday to Wednesday (UTC); a missed Monday is caught up later in the week
//   weeklyEmail(a, data, origin) -> { subject, text, html } for one subscriber, or null when the route has no fresh rate
// The email uses the same ranking as the route pages (rankRoute in alert.js), so it never disagrees with the site.
import R from "../../src/rank.js";

const DAY_MS = 86400000;

export function weekKey(now = Date.now()) {
  const d = new Date(now);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  t.setUTCDate(t.getUTCDate() + 4 - day); // Thursday of this week decides the year
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((t - yearStart) / DAY_MS + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function weeklyDue(now = Date.now()) {
  const day = new Date(now).getUTCDay();
  return day >= 1 && day <= 3;
}

// Whole numbers from 100 up (GBP 250, KES 41,289); two decimals below that (GBP 12.50).
export const money = (v, cur) => {
  const n = Number(v), d = n >= 100 || Number.isInteger(n) ? 0 : 2;
  return `${cur} ${n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d })}`;
};
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Mid-market change against the latest history day on or before seven days ago. Null when there is no such day.
export function midChange(history, route, midNow, now = Date.now()) {
  if (!(midNow > 0) || !history || !history.days) return null;
  const cutoff = new Date(now - 7 * DAY_MS).toISOString().slice(0, 10);
  const day = Object.keys(history.days).filter((d) => d <= cutoff && history.days[d] && history.days[d][route] && history.days[d][route].mid > 0).sort().pop();
  if (!day) return null;
  return (midNow / history.days[day][route].mid - 1) * 100;
}

// rows: ranked rows for the route and amount (rankRoute in alert.js). rn: routeName(route, data).
export function weeklyEmail(a, rows, rn, { origin = "https://sendfair.africa", history = null, mid = null, now = Date.now() } = {}) {
  const lead = R.leaders(rows || []);
  if (!lead.length) return null;
  const top = lead[0];
  const fresh = rows.filter((x) => !x.stale);
  const next = fresh.find((x) => x.pos !== top.pos && x.p.id !== top.p.id) || null;
  const s = rn.s, r = rn.r;
  const send = money(a.amount, s.currency), gets = money(top.gets, r.currency);
  const who = R.names(lead);
  const page = `${origin}${rn.path}?amount=${encodeURIComponent(a.amount)}&ref=weekly`;
  const stop = `${origin}/api/alert/stop?id=${encodeURIComponent(a.id)}&t=${encodeURIComponent(a.token)}`;
  const change = midChange(history, a.route, mid, now);
  const changeLine = change == null || !isFinite(change) ? ""
    : Math.abs(change) < 0.1 ? `The exchange rate is about the same as last week.`
    : `The exchange rate is ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}% on last week, so ${send} buys ${change > 0 ? "more" : "less"} ${r.currency} than it did.`;
  const gap = next ? top.gets - next.gets : 0;
  const nextLine = next && gap > 0 ? `Next best: ${next.p.name}, ${money(next.gets, r.currency)} (${money(gap, r.currency)} less).` : "";
  const subject = `This week: ${send} to ${r.name} gets ${gets} with ${who}`;
  const text = [
    `Your weekly SendFair rate for ${rn.label}.`,
    "",
    `Sending ${send} from ${s.short} to ${r.name}, the most that arrives today is ${gets} with ${who}, after fees and the exchange-rate margin.`,
    nextLine,
    changeLine,
    "",
    `Compare today's rates: ${page}`,
    "",
    "Rates change during the day, so confirm the final amount on the provider's site before you send.",
    "",
    `You get this email every Monday because you signed up at sendfair.africa. Stop these emails: ${stop}`,
    "SendFair, sendfair.africa"
  ].filter((l, i, all) => !(l === "" && all[i - 1] === "")).join("\n");
  const html = `<p style="color:#5c6287;font-size:14px;margin:0 0 8px">Your weekly SendFair rate · ${esc(rn.label)}</p>
<p style="font-size:17px;margin:0 0 12px">Sending <b>${esc(send)}</b> from ${esc(s.short)} to ${esc(r.name)}, the most that arrives today is <b>${esc(gets)}</b> with <b>${esc(who)}</b>, after fees and the exchange-rate margin.</p>
${nextLine ? `<p style="margin:0 0 8px">${esc(nextLine)}</p>` : ""}${changeLine ? `<p style="margin:0 0 8px">${esc(changeLine)}</p>` : ""}
<p style="margin:18px 0"><a href="${esc(page)}" style="background:#1b2470;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;display:inline-block">Compare today's rates</a></p>
<p style="color:#5c6287;font-size:13px">Rates change during the day, so confirm the final amount on the provider's site before you send. You get this email every Monday because you signed up at sendfair.africa. <a href="${esc(stop)}">Stop these emails</a>. SendFair, sendfair.africa</p>`;
  return { subject, text, html, stop };
}
