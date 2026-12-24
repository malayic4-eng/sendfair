// POST /api/correct  { kind, route, amount, payout, note, email?, website? }
// Stores a correction so a wrong rate or house price can be rechecked. No screenshot upload.
import { json, sha256 } from "../_lib.js";

const KINDS = new Set(["rate", "house", "other"]);
const clean = (t, n) => String(t || "").replace(/\s+/g, " ").replace(/<[^>]*>/g, "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, "[link removed]").trim().slice(0, n);

export async function onRequestPost(context) {
  const kv = context.env.SENDFAIR_KV;
  if (!kv) return json({ error: "Corrections are not switched on yet. Email hello@sendfair.africa." }, 503);
  let body;
  try { body = await context.request.json(); } catch { return json({ error: "Send the correction as JSON." }, 400); }
  if (body.website) return json({ ok: true });
  const kind = KINDS.has(body.kind) ? body.kind : "";
  const note = clean(body.note, 800);
  if (!kind) return json({ error: "Choose what is wrong." }, 400);
  if (note.length < 8) return json({ error: "Say what SendFair showed and what you saw." }, 400);
  const email = String(body.email || "").trim().slice(0, 120);
  const ip = context.request.headers.get("CF-Connecting-IP") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const rl = "rl:corr:" + (await sha256(`${ip}|${day}`)).slice(0, 24);
  if (await kv.get(rl)) return json({ error: "Thank you. We already have a correction from you today." }, 429);
  await kv.put(rl, "1", { expirationTtl: 2 * 86400 });
  const id = crypto.randomUUID();
  await kv.put(`corr:${id}`, JSON.stringify({
    id, at: new Date().toISOString(), kind,
    route: clean(body.route, 80), amount: clean(body.amount, 40), payout: clean(body.payout, 40),
    note, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ""
  }), { expirationTtl: 60 * 60 * 24 * 365 });
  return json({ ok: true });
}

export function onRequest() {
  return json({ error: "Use POST." }, 405, { allow: "POST" });
}
