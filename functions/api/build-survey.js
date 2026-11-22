// "What did your build cost?" survey (22 Nov 2026). Readers who built a house back home tell us what it
// really cost, so SendFair's estimates can be checked against real builds.
//   POST /api/build-survey   JSON answers -> stored in KV (bsurv:<id>), one per visitor per day
//   GET  /admin/build-survey [?csv=1]  list (behind the admin gate in src/worker.js)
// Nothing personal is required. An optional email is kept only to send the results, and is never shown
// on the site. Links, phone numbers and HTML are stripped from free text.
import { json, sha256 } from "../_lib.js";

const YEAR = 60 * 60 * 24 * 365;
const STAGES = ["planning", "building", "finished"];
const INCLUDES = ["land", "materials", "labour", "finishes", "fees"];
const clean = (t, n = 300) => String(t || "").replace(/\s+/g, " ").replace(/<[^>]*>/g, "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, "[link removed]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[number removed]").trim().slice(0, n);

export function validate(body, countries) {
  const country = String(body.country || "");
  if (!countries.includes(country)) return { error: "Choose the country you built in." };
  const stage = STAGES.includes(body.stage) ? body.stage : null;
  if (!stage) return { error: "Choose how far the build is." };
  const amount = Number(String(body.amount || "").replace(/[, ]/g, ""));
  if (!(amount > 0) || amount > 1e12) return { error: "Enter the total spent so far, as a number." };
  const currency = String(body.currency || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Choose the currency." };
  const bedrooms = Math.round(Number(body.bedrooms));
  const size = Number(body.size) > 0 && Number(body.size) < 5000 ? Math.round(Number(body.size)) : null;
  const year = Math.round(Number(body.year));
  const email = String(body.email || "").trim().slice(0, 120);
  return {
    ok: {
      country, town: clean(body.town, 60), stage, amount, currency,
      bedrooms: bedrooms >= 1 && bedrooms <= 12 ? bedrooms : null, size,
      year: year >= 2000 && year <= 2035 ? year : null,
      includes: (Array.isArray(body.includes) ? body.includes : []).filter((x) => INCLUDES.includes(x)),
      surprise: clean(body.surprise), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ""
    }
  };
}

export async function onRequestPost(context, countries) {
  const kv = context.env.SENDFAIR_KV;
  if (!kv) return json({ error: "The survey is not switched on yet." }, 503);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Send the answers as JSON." }, 400); }
  if (body.website) return json({ ok: true }); // honeypot
  const v = validate(body, countries);
  if (v.error) return json({ error: v.error }, 400);
  const ip = context.request.headers.get("CF-Connecting-IP") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const rl = "rl:bsurv:" + (await sha256(`${ip}|${day}`)).slice(0, 24);
  if (await kv.get(rl)) return json({ error: "Thank you, we already have your answers for today." }, 429);
  await kv.put(rl, "1", { expirationTtl: 2 * 86400 });
  const id = crypto.randomUUID();
  await kv.put(`bsurv:${id}`, JSON.stringify({ id, at: new Date().toISOString(), ...v.ok }), { expirationTtl: 3 * YEAR });
  return json({ ok: true });
}

export async function adminList(context) {
  const kv = context.env.SENDFAIR_KV;
  const url = new URL(context.request.url);
  const items = [];
  let cursor;
  do {
    const page = await kv.list({ prefix: "bsurv:", cursor });
    for (const k of page.keys) { const v = await kv.get(k.name); if (v) items.push(JSON.parse(v)); }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor && items.length < 2000);
  items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const cols = ["at", "country", "town", "stage", "amount", "currency", "bedrooms", "size", "year", "includes", "surprise", "email"];
  const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (url.searchParams.get("csv")) {
    const q = (s) => `"${String(Array.isArray(s) ? s.join(" ") : s == null ? "" : s).replace(/"/g, '""')}"`;
    const csv = [cols.join(","), ...items.map((i) => cols.map((c) => q(i[c])).join(","))].join("\n");
    return new Response(csv, { headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=build-survey.csv" } });
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rows = items.map((i) => `<tr>${cols.slice(0, 11).map((c) => `<td>${esc(Array.isArray(i[c]) ? i[c].join(", ") : c === "amount" ? Number(i[c]).toLocaleString("en") : i[c])}</td>`).join("")}</tr>`).join("");
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Build cost survey</title>
<style>body{font:15px system-ui;margin:24px}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px 8px;font-size:13px;vertical-align:top}</style>
<h1>Build cost survey</h1><p>${items.length} answer(s). <a href="?csv=1">Download CSV</a> · <a href="/admin/">Rate Desk</a></p>
<table><tr>${cols.slice(0, 11).map((c) => `<th>${c}</th>`).join("")}</tr>${rows}</table>`, { headers: { ...noStore, "Content-Type": "text/html; charset=utf-8" } });
}
