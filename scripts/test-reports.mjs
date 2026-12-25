// Delivery reports: concurrent reports must all be counted (no read-modify-write race).
import assert from "node:assert/strict";
const store = new Map();
const kv = {
  async get(k) { await new Promise((r) => setTimeout(r, 1)); return store.has(k) ? store.get(k) : null; },
  async put(k, v) { await new Promise((r) => setTimeout(r, 1)); store.set(k, String(v)); },
  async list({ prefix, cursor }) { const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })); return { keys, list_complete: true }; },
};
const assets = {
  fetch: async (u) => {
    const p = new URL(u).pathname;
    const body = p.endsWith("corridors.json")
      ? { senders: [{ id: "uk" }], receivers: [{ id: "kenya" }] }
      : { providers: [{ id: "wise" }, { id: "remitly" }] };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  },
};
const { onRequestPost } = await import("../functions/api/report.js");
const { onRequestGet } = await import("../functions/api/reports.js");
const post = (ip, provider) => onRequestPost({
  env: { SENDFAIR_KV: kv, ASSETS: assets },
  request: new Request("https://x/api/report", { method: "POST", headers: { "CF-Connecting-IP": ip, "content-type": "application/json" }, body: JSON.stringify({ route: "uk-kenya", provider, bucket: "under1h" }) }),
});
const results = await Promise.all([post("1.1.1.1", "wise"), post("2.2.2.2", "wise"), post("3.3.3.3", "wise"), post("4.4.4.4", "remitly")]);
for (const r of results) assert.equal(r.status, 200, await r.clone().text());
const res = await onRequestGet({ env: { SENDFAIR_KV: kv, ASSETS: assets }, request: new Request("https://x/api/reports?route=uk-kenya") });
const j = await res.json();
assert.equal(j.providers.wise.n, 3, JSON.stringify(j));
assert.equal(j.providers.remitly.n, 1);
// Same visitor twice in a day is refused.
assert.equal((await post("1.1.1.1", "wise")).status, 429);
// Every route at once (the delivery-times page): same counts, no comments.
const all = await (await onRequestGet({ env: { SENDFAIR_KV: kv, ASSETS: assets }, request: new Request("https://x/api/reports?all=1") })).json();
assert.equal(all.routes["uk-kenya"].wise.n, 3, JSON.stringify(all));
assert.equal(all.routes["uk-kenya"].wise.typical, "Under 1 hour");
assert.equal(all.total, 4);
assert.equal(all.comments, undefined);
// A filled hidden field (a bot) is answered politely and nothing is saved.
const before = store.size;
const bot = await onRequestPost({ env: { SENDFAIR_KV: kv, ASSETS: assets }, request: new Request("https://x/api/report", { method: "POST", headers: { "CF-Connecting-IP": "9.9.9.9", "content-type": "application/json" }, body: JSON.stringify({ route: "uk-kenya", provider: "wise", bucket: "under1h", website: "http://spam" }) }) });
assert.equal(bot.status, 200);
assert.equal(store.size, before);
console.log("reports: all tests passed");
