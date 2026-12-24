// /api/ask accepts only requests whose Origin (or, without one, Referer) is https://sendfair.africa or the
// request's own origin. 400 = allowed through (empty question), 403 = refused.  node scripts/test-ask.mjs
import { onRequestPost } from "../functions/api/ask.js";
const mk = (url, h) => new Request(url, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify({ question: "" }) });
const cases = [
  ["https://sendfair.africa/api/ask", {}, 403],
  ["https://sendfair.africa/api/ask", { Origin: "https://evil.example" }, 403],
  ["https://sendfair.africa/api/ask", { Origin: "null" }, 403],
  ["https://sendfair.africa/api/ask", { Referer: "https://evil.example/x" }, 403],
  ["https://sendfair.africa/api/ask", { Referer: "not a url" }, 403],
  ["https://sendfair.africa/api/ask", { Origin: "https://sendfair.africa" }, 400],
  ["https://sendfair.africa/api/ask", { Referer: "https://sendfair.africa/send-money/uk-to-kenya/" }, 400],
  ["https://sendfair.x.workers.dev/api/ask", { Origin: "https://sendfair.x.workers.dev" }, 400],
  ["https://sendfair.x.workers.dev/api/ask", { Origin: "https://other.x.workers.dev" }, 403],
  ["https://sendfair.africa/api/ask", { Origin: "https://evil.example", Referer: "https://sendfair.africa/" }, 403],
];
let bad = 0;
for (const [u, h, want] of cases) {
  const r = await onRequestPost({ request: mk(u, h), env: {} });
  const ok = r.status === want; if (!ok) bad++;
  console.log(ok ? "ok" : "FAIL", r.status, want, u, JSON.stringify(h));
}
console.log(`ask origin: ${cases.length} cases, ${bad} failure(s)`);
if (bad) process.exit(1);

// Route answers come from the ranking, with the currency on every figure (24 Dec 2026 audit).
import { routeAnswer } from "../functions/api/ask.js";
const ans = routeAnswer({ s: { id: "uk", label: "UK", short: "the UK", currency: "GBP" }, r: { id: "kenya", name: "Kenya", currency: "KES" }, amount: 250, midr: 166.16, top: [{ name: "Taptap Send", gets: 41250, rate: 165, fee: 0 }, { name: "Wise", gets: 40831, rate: 166.164, fee: 4.27 }] });
const want = ["From the UK to Kenya, for GBP 250", "1. Taptap Send: KES 41,250 arrives (rate 165.00, no fee)", "2. Wise: KES 40,831 arrives (rate 166.16, GBP 4.27 fee)", "/send-money/uk-to-kenya/?amount=250"];
const flat = ans.replace(/\s/g, " ");
const miss = want.filter((w) => !flat.includes(w));
console.log(miss.length ? "FAIL route answer missing: " + miss.join(" | ") + "\n" + JSON.stringify(ans) : "ok route answer");
if (miss.length) process.exit(1);
