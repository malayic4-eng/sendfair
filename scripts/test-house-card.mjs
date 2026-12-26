// House share pictures and house-cost widget: checks that every figure matches the calculator pages of the
// same build, that each calculator page points at its own picture, and that the widget handler behaves.
// When satori is installed (npm ci, as in the PR check), it also renders sample pictures to dist/og-test-house-*.png.
// Run after the build: node scripts/test-house-card.mjs
import fs from "node:fs";
import { houseCard, houseModel, planModel } from "../src/og-house.mjs";

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const html = (rel) => { const f = new URL("../dist/" + rel + "index.html", import.meta.url); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""; };
const cards = read("../dist/data/house-cards.json");
const checks = [];
const ok = (name, cond, info = "") => checks.push([name, !!cond, info]);
const fmt = (n, cur) => cur + " " + Math.round(n).toLocaleString("en");

const ids = Object.keys(cards.countries);
ok("17 countries", ids.length === 17, ids.length);
let tableMismatch = [], factMismatch = [], ogMissing = [], picLink = [];
for (const id of ids) {
  const c = cards.countries[id];
  const page = html(`cost-to-build/${id}/`);
  // Size table on the country calculator: "<td>N-bedroom...</td><td>m²</td><td class="num">KES 1,234</td>"
  for (const [b, x] of Object.entries(c.sizes)) {
    const re = new RegExp(`>${b}-bedroom(?:</a>)?</td><td>${x.m2} m²</td><td class="num">${fmt(x.total, c.currency).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</td>`);
    if (!re.test(page)) tableMismatch.push(`${id} ${b}`);
  }
  if (!page.includes(`<meta property="og:image" content="https://sendfair.africa/og/house.png?c=${id}">`)) ogMissing.push(id);
  if (!page.includes(`/og/house.png?c=${id}&amp;size=story`)) picLink.push(id);
  for (const b of ["2", "3", "4"]) {
    const sp = html(`cost-to-build/${id}/${b}-bedroom/`);
    if (!sp) continue;
    const std = (sp.match(/<span class="k">Standard<\/span><span class="v num">([^<]+)<\/span>/) || [])[1];
    if (std !== fmt(c.sizes[b].total, c.currency)) factMismatch.push(`${id} ${b}: page ${std} vs card ${fmt(c.sizes[b].total, c.currency)}`);
    if (!sp.includes(`content="https://sendfair.africa/og/house.png?c=${id}&amp;b=${b}"`)) ogMissing.push(`${id}/${b}-bedroom`);
  }
  for (const slug of Object.keys(c.cities || {})) {
    const cp = html(`cost-to-build/${id}/${slug}/`);
    if (cp && !cp.includes(`og/house.png?c=${id}&amp;b=3&amp;city=${slug}`)) ogMissing.push(`${id}/${slug}`);
  }
}
ok("size tables match the card data", !tableMismatch.length, tableMismatch.slice(0, 5).join(", "));
ok("size pages' standard total matches", !factMismatch.length, factMismatch.slice(0, 5).join("; "));
ok("calculator pages point at their own picture", !ogMissing.length, ogMissing.slice(0, 8).join(", "));
ok("country pages link to the Status picture", !picLink.length, picLink.join(", "));
ok("homepage keeps its own picture", html("").includes('content="https://sendfair.africa/og/home.png"'));

// Models
let bad = [];
for (const id of ids) {
  if (!houseModel(cards, { c: id })) bad.push(id + " sizes");
  for (const b of ["1", "2", "3", "4", "5"]) if (cards.countries[id].sizes[b] && !houseModel(cards, { c: id, b })) bad.push(id + " " + b);
  for (const slug of Object.keys(cards.countries[id].cities || {})) if (!houseModel(cards, { c: id, b: "3", city: slug })) bad.push(id + " " + slug);
}
ok("a model for every country, size and city", !bad.length, bad.join(", "));
ok("unknown country gives no picture", houseModel(cards, { c: "atlantis", b: "3" }) === null);
ok("unknown city gives no picture", houseModel(cards, { c: "kenya", b: "3", city: "gotham" }) === null);
const k3 = houseModel(cards, { c: "kenya", b: "3" });
ok("Kenya 3-bed figure", k3 && k3.total === fmt(cards.countries.kenya.sizes["3"].total, "KES"), k3 && k3.total);
ok("Kenya pounds and dollars", k3 && /^about £[\d,]+ · \$[\d,]+$/.test(k3.abroad), k3 && k3.abroad);
ok("Plot group named plainly", k3 && k3.top.every(([g]) => g !== "Plot"), k3 && JSON.stringify(k3.top));
const zw = houseModel(cards, { c: "zimbabwe", b: "3" });
ok("Zimbabwe (USD) shows pounds only", zw && /^about £[\d,]+$/.test(zw.abroad), zw && zw.abroad);
const conv = ids.find((id) => cards.countries[id].converted);
ok("fewer-local-prices note on converted countries", conv && /Fewer local prices/.test(houseModel(cards, { c: conv, b: "3" }).note), conv);
const plan = { id: "abc123", country: "kenya", receipt: { countryName: "Kenya", city: "Nairobi", citySlug: "nairobi", currency: "KES", houseName: "4 bedroom", total: 4761512, updated: "2026-12-16", stages: [{ group: "Structure", cost: 1426908 }, { group: "Plot", cost: 705000 }, { group: "Finishes", cost: 1131009 }] } };
const pm = planModel(plan, { USD: 1, KES: 130, GBP: 0.78 }, false);
ok("plan model", pm && pm.total === "KES 4,761,512" && pm.place === "Nairobi, Kenya" && pm.houseName === "A 4 bedroom house" && pm.date === "16 Dec 2026", pm && JSON.stringify([pm.total, pm.place, pm.houseName, pm.date]));
ok("plan model pounds and dollars", pm && pm.abroad === "about £28,570 · $36,630", pm && pm.abroad);
ok("plan without total gives no picture", planModel({ receipt: { total: 0, currency: "KES" } }, {}, false) === null);

// The widget handler, against dist/ and an in-memory KV and cache (as in test-embed.mjs)
const store = new Map();
globalThis.caches = { default: { match: async (k) => (store.has(k.url) ? store.get(k.url).clone() : undefined), put: async (k, r) => { store.set(k.url, r); } } };
const { embedHouse } = await import("../src/embed-house.mjs");
const kv = new Map();
const env = {
  SENDFAIR_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } },
  ASSETS: { fetch: async (req) => { const p = new URL(req.url).pathname; const f = new URL("../dist" + p, import.meta.url); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response("", { status: 404 }); } }
};
const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const get = (q, ref) => embedHouse(new Request("https://sendfair.africa/embed/house/" + q, { headers: ref ? { referer: ref } : {} }), env, ctx);
const res = await get("?c=ghana&b=4&theme=light", "https://www.ghana-diaspora.example/news/1");
const body = await res.text();
ok("widget 200 html", res.status === 200 && /text\/html/.test(res.headers.get("content-type")), res.status);
ok("widget under 30 KB", body.length < 30000, body.length + " bytes");
ok("widget may be framed", /frame-ancestors \*/.test(res.headers.get("content-security-policy") || "") && !res.headers.get("x-frame-options"));
ok("widget noindex", res.headers.get("x-robots-tag") === "noindex");
ok("widget shows the card total", body.includes(`id="tot">${fmt(cards.countries.ghana.sizes["4"].total, "GHS")}<`));
ok("widget links to the calculator", body.includes('href="https://sendfair.africa/cost-to-build/ghana/?size=4&amp;ref=embed"'));
ok("widget has no outside scripts", !/<script[^>]+src=/.test(body) && !/https?:\/\/(?!sendfair\.africa)[a-z0-9.-]+\//i.test(body.replace(/https:\/\/www\.w3\.org[^"']*/g, "")));
ok("widget lists 17 countries", (body.match(/<option /g) || []).length === 17);
ok("dark theme", (await (await get("?c=kenya&b=3&theme=dark", "https://a.example/")).text()).includes("--bg:#111853"));
ok("bad size 400", (await get("?c=kenya&b=9")).status === 400);
ok("bad country 400", (await get("?c=ke%3Cnya&b=3")).status === 400);
ok("unknown country 404", (await get("?c=atlantis&b=3")).status === 404);
ok("defaults to Kenya 3-bed", (await (await get("", "https://b.example/")).text()).includes(`id="tot">${fmt(cards.countries.kenya.sizes["3"].total, "KES")}<`));
await Promise.all(waits);
const keys = [...kv.keys()];
ok("loads counted per host as #house", keys.some((k) => /^embed:\d{4}-\d{2}-\d{2}:ghana-diaspora\.example#house$/.test(k)), keys.join(", "));
const before = kv.size;
await get("?c=kenya&b=3", "https://sendfair.africa/embed/");
await Promise.all(waits);
ok("own preview not counted", kv.size === before);
// The widget's own script runs and redraws in a tiny fake DOM is out of scope; check it parses.
const script = (body.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || "";
let parses = true; try { new Function(script); } catch (e) { parses = String(e); }
ok("widget script parses", parses === true, parses);
const embedPage = html("embed/");
ok("embed page has both widgets", embedPage.includes('id="sf-embed-house"') && embedPage.includes('id="sf-embed"'));
const scripts = [...embedPage.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
let pageParse = true; for (const sc of scripts) { try { new Function(sc); } catch (e) { pageParse = String(e); } }
ok("embed page scripts parse", pageParse === true, pageParse);

// Render sample pictures when satori is installed (PR check). Locally without node_modules this is skipped.
let rendered = "skipped (satori not installed)";
try {
  const { default: satori } = await import("satori");
  const { initWasm, Resvg } = await import("@resvg/resvg-wasm");
  const font400 = fs.readFileSync(new URL("../src/fonts/figtree-latin-400-normal.woff", import.meta.url));
  const font700 = fs.readFileSync(new URL("../src/fonts/figtree-latin-700-normal.woff", import.meta.url));
  await initWasm(fs.readFileSync(new URL("../node_modules/@resvg/resvg-wasm/index_bg.wasm", import.meta.url)));
  const fonts = [{ name: "Figtree", data: font400, weight: 400 }, { name: "Figtree", data: font700, weight: 700 }];
  const samples = [
    ["kenya-3-wide", houseModel(cards, { c: "kenya", b: "3" })],
    ["kenya-3-story", houseModel(cards, { c: "kenya", b: "3", story: true })],
    ["kenya-sizes-wide", houseModel(cards, { c: "kenya" })],
    ["kenya-sizes-story", houseModel(cards, { c: "kenya", story: true })],
    ["nigeria-5-wide", houseModel(cards, { c: "nigeria", b: "5" })],
    ["ivorycoast-3-wide", houseModel(cards, { c: "ivorycoast", b: "3" })],
    ["zimbabwe-sizes-wide", houseModel(cards, { c: "zimbabwe" })],
    ["uganda-5-story", houseModel(cards, { c: "uganda", b: "5", story: true })],
    ["drc-5-wide", houseModel(cards, { c: "drc", b: "5" })],
    ["plan-story", planModel(plan, { USD: 1, KES: 130, GBP: 0.78 }, true)]
  ];
  for (const [name, m] of samples) {
    const w = m.story ? 1080 : 1200, h = m.story ? 1920 : 630;
    const svg = await satori(houseCard(m), { width: w, height: h, fonts });
    const png = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng());
    fs.writeFileSync(new URL(`../dist/og-test-house-${name}.png`, import.meta.url), png);
    if (process.env.PRINT_HOUSE_PICTURES) console.log(`PICTURE ${name} ` + png.toString("base64"));
    ok(`rendered ${name}`, png.length > 10000 && png.readUInt32BE(16) === w && png.readUInt32BE(20) === h, png.length + " bytes");
  }
  rendered = samples.length + " pictures in dist/og-test-house-*.png";
} catch (e) {
  if (!/Cannot find (package|module)|ERR_MODULE_NOT_FOUND/.test(String(e && e.message || e))) ok("render pictures", false, String(e && e.stack || e));
}

let fail = 0;
for (const [name, pass, info] of checks) { if (!pass) fail++; console.log((pass ? "ok   " : "FAIL ") + name + (info !== "" && !pass ? " — " + info : "")); }
console.log(`${checks.length - fail}/${checks.length} house card checks passed; rendering: ${rendered}`);
if (fail) process.exit(1);
