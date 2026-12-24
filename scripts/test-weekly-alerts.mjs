// Free weekly rate email (functions/api/alert.js + functions/api/weekly.js), offline.
// Uses the built site data in dist/data (run node scripts/build.mjs first), with every quote's check time
// moved to just before the test's "now", so the test doesn't depend on the day it runs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
if (!fs.existsSync(path.join(DIST, "data/quotes.json"))) {
  console.error("dist/data is missing: run node scripts/build.mjs first.");
  process.exit(1);
}

const { weekKey, weeklyDue, weeklyEmail, midChange } = await import("../functions/api/weekly.js");
const alert = await import("../functions/api/alert.js");

let passed = 0;
const ok = (name, cond, extra = "") => { assert.ok(cond, `${name} ${extra}`); passed++; };

// ---- weeks ----
ok("week of Mon 21 Dec 2026", weekKey(Date.parse("2026-12-21T08:30:00Z")) === "2026-W52", weekKey(Date.parse("2026-12-21T08:30:00Z")));
ok("1 Jan 2027 is in 2026-W53", weekKey(Date.parse("2027-01-01T12:00:00Z")) === "2026-W53", weekKey(Date.parse("2027-01-01T12:00:00Z")));
ok("Mon 4 Jan 2027 starts 2027-W01", weekKey(Date.parse("2027-01-04T08:30:00Z")) === "2027-W01");
ok("Monday is due", weeklyDue(Date.parse("2027-01-04T08:30:00Z")));
ok("Wednesday is still due (catch-up)", weeklyDue(Date.parse("2027-01-06T18:30:00Z")));
ok("Thursday is not due", !weeklyDue(Date.parse("2027-01-07T08:30:00Z")));
ok("Sunday is not due", !weeklyDue(Date.parse("2027-01-03T08:30:00Z")));

// ---- fake Cloudflare bindings ----
let NOW = Date.parse("2027-01-04T08:30:00Z"); // a Monday
const readDist = (p) => JSON.parse(fs.readFileSync(path.join(DIST, p), "utf8"));
function quotesAt(now) {
  const q = readDist("data/quotes.json");
  for (const list of Object.values(q.quotes || {})) for (const x of list) x.checkedAt = new Date(now - 3600000).toISOString();
  return q;
}
const assets = {
  async fetch(req) {
    const p = new URL(req instanceof Request ? req.url : String(req)).pathname;
    if (p === "/data/quotes.json") return Response.json(quotesAt(NOW));
    const f = path.join(DIST, p);
    if (!fs.existsSync(f)) return new Response("not found", { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { "content-type": "application/json" } });
  }
};
const store = new Map(); // name -> { value, metadata }
let kvGets = 0;
const kv = {
  async get(k) { kvGets++; return store.has(k) ? store.get(k).value : null; },
  async put(k, v, o = {}) { store.set(k, { value: String(v), metadata: o.metadata || null }); },
  async delete(k) { store.delete(k); },
  async list({ prefix, cursor }) {
    const all = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
    const start = cursor ? Number(cursor) : 0, end = start + 100;
    return { keys: all.slice(start, end).map((name) => ({ name, metadata: store.get(name).metadata })), list_complete: end >= all.length, cursor: String(end) };
  }
};
const sent = [];
let refuseHeaders = false;
const email = { async send(m) { if (refuseHeaders && m.headers) throw new Error("E_HEADER_NOT_ALLOWED"); sent.push(m); return { messageId: String(sent.length) }; } };
const env = (extra = {}) => ({ SENDFAIR_KV: kv, ASSETS: assets, EMAIL: email, ...extra });
const post = (body, e = env(), ip = "1.1.1.1") => alert.onRequestPost({ env: e, request: new Request("https://sendfair.africa/api/alert", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify(body) }) });
const link = (kind, a, method = "GET") => ({ env: env(), request: new Request(`https://sendfair.africa/api/alert/${kind}?id=${encodeURIComponent(a.id)}&t=${a.token}`, { method }) });
const alertsOf = () => [...store.entries()].filter(([k]) => k.startsWith("alert:")).map(([, v]) => JSON.parse(v.value));

// ---- sign-up ----
let r = await post({ kind: "weekly", route: "uk-kenya", email: "a@example.com" }, env({ EMAIL: undefined }));
ok("no email sending -> 503 so the box falls back to the newsletter", r.status === 503);
ok("nothing stored without email sending", alertsOf().length === 0);

r = await post({ kind: "weekly", route: "uk-kenya", email: "A@Example.com" });
let j = await r.json();
ok("weekly sign-up accepted", r.status === 200 && j.ok && j.kind === "weekly", JSON.stringify(j));
let a = alertsOf()[0];
ok("stored as weekly, unconfirmed, lower-case email", a && a.kind === "weekly" && !a.confirmed && a.email === "a@example.com");
ok("no amount given -> the usual GBP amount", a.amount === 250, String(a.amount));
ok("no target on a weekly alert", a.target === undefined);
ok("weekly metadata on the key", store.get(`alert:${a.id}`).metadata.k === "w" && store.get(`alert:${a.id}`).metadata.c === 0);
ok("confirmation email sent", sent.length === 1 && /Confirm your free weekly/.test(sent[0].subject) && sent[0].to === "a@example.com");
ok("confirmation email holds the confirm link", sent[0].text.includes(`/api/alert/confirm?id=${a.id}&t=${a.token}`));

r = await post({ kind: "weekly", route: "uk-kenya", email: "a@example.com" });
ok("signing up again while pending replaces the pending one", r.status === 200 && alertsOf().length === 1 && alertsOf()[0].id !== a.id);
a = alertsOf()[0];

r = await post({ kind: "weekly", route: "nowhere-kenya", email: "b@example.com" });
ok("unknown route refused", r.status === 400);
r = await post({ kind: "weekly", route: "uk-kenya", email: "not-an-email" });
ok("bad email refused", r.status === 400);
r = await post({ kind: "weekly", route: "uk-kenya", email: "c@example.com" }, env({ TURNSTILE_SECRET: "x" }));
ok("captcha required when Turnstile is on", r.status === 400 && /captcha/i.test((await r.json()).error));

// ---- confirm: a page with a button; only the button (POST) confirms ----
let page = await alert.onConfirm(link("confirm", a));
ok("GET confirm shows a button and confirms nothing", /<form method="post">/.test(await page.text()) && !alertsOf()[0].confirmed);
page = await alert.onConfirm({ env: env(), request: new Request(`https://sendfair.africa/api/alert/confirm?id=${encodeURIComponent(a.id)}&t=wrong`, { method: "POST" }) });
ok("wrong token refused", /not recognised/.test(await page.text()) && !alertsOf()[0].confirmed);
page = await alert.onConfirm(link("confirm", a, "POST"));
ok("POST confirm switches it on", /signed up/i.test(await page.text()) && alertsOf()[0].confirmed);
ok("metadata marks it confirmed", store.get(`alert:${a.id}`).metadata.c === 1);
r = await post({ kind: "weekly", route: "uk-kenya", email: "a@example.com" });
j = await r.json();
ok("signing up again once confirmed keeps the confirmed one", j.already === true && alertsOf().length === 1);

// ---- Monday run ----
sent.length = 0;
let res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("Monday run sends one weekly email", res.weeklySent === 1 && sent.length === 1, JSON.stringify(res));
let m = sent[0];
ok("subject names the amount, country and best service", /^This week: GBP 250 to Kenya gets KES [\d,]+ with /.test(m.subject), m.subject);
ok("email links the route page with the amount", m.text.includes("https://sendfair.africa/send-money/uk-to-kenya/?amount=250&ref=weekly"));
ok("email has a stop link", m.text.includes(`/api/alert/stop?id=${encodeURIComponent(a.id)}&t=${a.token}`) && m.html.includes("Stop these emails"));
ok("one-click unsubscribe headers", /^<https:\/\/sendfair\.africa\/api\/alert\/stop\?/.test(m.headers["List-Unsubscribe"]) && m.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click");
ok("lastWeek recorded", alertsOf()[0].lastWeek === "2027-W01" && store.get(`alert:${a.id}`).metadata.lw === "2027-W01");

const best = alert.bestFor({ ...(await alert.loadData(env(), "https://sendfair.africa")) }, "uk-kenya", 250, NOW);
ok("the email's figure is the site's best figure", best && m.subject.includes(Math.round(best.gets).toLocaleString("en")), `${m.subject} vs ${best && best.gets}`);

sent.length = 0; kvGets = 0;
NOW += 10 * 3600000; // Monday evening run
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("second run the same week sends nothing", res.weeklySent === 0 && sent.length === 0);
ok("and skips the key without reading it", kvGets === 0, String(kvGets));

NOW = Date.parse("2027-01-07T08:30:00Z"); // Thursday
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("Thursday sends nothing", res.weeklySent === 0 && sent.length === 0);

NOW = Date.parse("2027-01-11T08:30:00Z"); // next Monday
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("next Monday sends again", res.weeklySent === 1 && sent.length === 1);

// List-Unsubscribe refused by the sender -> the email still goes, without those headers.
sent.length = 0; refuseHeaders = true;
NOW = Date.parse("2027-01-18T08:30:00Z");
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("headers refused -> sent without them", res.weeklySent === 1 && sent.length === 1 && !sent[0].headers);
refuseHeaders = false;

// ---- per-run cap ----
for (let i = 0; i < alert.WEEKLY_PER_RUN + 10; i++) {
  const id = `cap${String(i).padStart(4, "0")}:x`;
  const b = { id, kind: "weekly", email: `p${i}@example.com`, route: "us-nigeria", amount: 300, token: "t" + i, confirmed: true, lastWeek: "" };
  await kv.put(`alert:${id}`, JSON.stringify(b), { metadata: { k: "w", c: 1, lw: "" } });
}
sent.length = 0;
NOW = Date.parse("2027-01-25T08:30:00Z");
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("a run sends at most WEEKLY_PER_RUN", res.weeklySent === alert.WEEKLY_PER_RUN && res.weeklyLeft === 11, JSON.stringify(res));
NOW += 10 * 3600000;
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("the rest go in the next run", res.weeklySent === 11 && res.weeklyLeft === 0, JSON.stringify(res));

// ---- stop: a page with a button; the button or the mail app's one-click POST deletes ----
page = await alert.onStop(link("stop", a));
ok("GET stop shows a button and deletes nothing", /<form method="post">/.test(await page.text()) && store.has(`alert:${a.id}`));
page = await alert.onStop(link("stop", a, "POST"));
ok("POST stop deletes the address", /stopped/i.test(await page.text()) && !store.has(`alert:${a.id}`));

// ---- target alerts still work as before ----
sent.length = 0;
r = await post({ route: "uk-ghana", email: "t@example.com", amount: 250, target: 1 }, env(), "9.9.9.9");
ok("target alert accepted", r.status === 200 && (await r.json()).kind === "target");
const t = alertsOf().find((x) => x.email === "t@example.com");
ok("target alert has no weekly kind", t && !t.kind && t.target === 1 && /Confirm your SendFair alert/.test(sent[0].subject));
r = await post({ route: "uk-ghana", email: "t2@example.com", amount: 250 }, env(), "9.9.9.9");
ok("target alert without a target refused", r.status === 400);
await alert.onConfirm(link("confirm", t, "POST"));
sent.length = 0;
NOW = Date.parse("2027-01-28T08:30:00Z"); // Thursday: no weekly emails, but target alerts fire any day
res = await alert.runAlerts(env(), "https://sendfair.africa", NOW);
ok("reached target alert fires and is deleted", res.fired === 1 && /^Rate alert:/.test(sent[0].subject) && !store.has(`alert:${t.id}`), JSON.stringify(res));

// ---- the email itself ----
const rn = alert.routeName("uk-kenya", await alert.loadData(env(), "https://sendfair.africa"));
ok("no fresh rate -> no email", weeklyEmail({ id: "x", token: "y", amount: 250, route: "uk-kenya" }, [], rn) === null);
const hist = { days: { "2027-01-01": { "uk-kenya": { mid: 160 } } } };
ok("rate change against a week ago", Math.abs(midChange(hist, "uk-kenya", 164, Date.parse("2027-01-11T08:30:00Z")) - 2.5) < 1e-9);
ok("no history a week back -> no change line", midChange(hist, "uk-kenya", 164, Date.parse("2027-01-05T08:30:00Z")) === null);

console.log(`test-weekly-alerts: ${passed} checks passed`);
