// Who is counted in Google Analytics (26 Dec 2026): data-centre networks (Facebook previews, cloud
// servers) and the owner's own browsers (?sf-count=off) are not. Runs src/app.js in a small fake
// browser and checks whether the Google Analytics script gets added to the page.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { isDatacentre, whereInfo, whereResponse } from "../src/datacentre.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const appJs = fs.readFileSync(path.join(here, "../src/app.js"), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 30));

// --- the network list ---
assert.equal(isDatacentre(32934), true, "Meta is a data centre");
assert.equal(isDatacentre("16509"), true, "AWS as a string");
assert.equal(isDatacentre(13335), false, "Cloudflare WARP / Private Relay carry real people");
assert.equal(isDatacentre(33771), false, "Safaricom is a home and mobile network");
assert.equal(isDatacentre(undefined), false);
assert.deepEqual(whereInfo({ country: "KE", asn: 33771 }), { cc: "KE", dc: false });
assert.deepEqual(whereInfo({ country: "US", asn: 32934 }), { cc: "US", dc: true });
assert.deepEqual(whereInfo({ country: "<script>", asn: "x" }), { cc: "", dc: false });
assert.deepEqual(whereInfo(undefined), { cc: "", dc: false });
{
  const res = whereResponse({ cf: { country: "GB", asn: 16509 } });
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await res.json(), { cc: "GB", dc: true });
}

// --- a tiny browser ---
// Anything the page script asks of an element that this fake doesn't model answers with a harmless
// stand-in that can be called, read or chained, so the rest of app.js runs as on a real page.
function deep() {
  const f = function () {};
  return new Proxy(f, {
    get: (t, p) => (p === Symbol.toPrimitive ? () => "" : p === "then" || typeof p === "symbol" ? undefined : p === "length" ? 0 : deep()),
    apply: () => deep(),
    set: () => true,
  });
}
function makeEl(tag) {
  return new Proxy(baseEl(tag), { get: (t, p) => (p in t ? t[p] : p === "then" || typeof p === "symbol" ? undefined : deep()) });
}
function baseEl(tag) {
  const el = {
    tagName: String(tag).toUpperCase(), children: [], attrs: {}, style: {}, dataset: {}, hidden: false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    insertBefore(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    closest() { return null; }, contains() { return false; }, focus() {}, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
    cloneNode() { return makeEl(tag); }, replaceWith() {}, scrollIntoView() {}, after() {}, before() {}, append() {}, prepend() {},
    matches() { return false; }, click() {}, blur() {}, select() {}, showModal() {}, close() {}, insertAdjacentHTML() {}, getElementsByTagName() { return []; },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html || ""; }, textContent: "",
  };
  return el;
}
async function run({ search = "", where, store = {}, session = {} }) {
  const head = makeEl("head"), body = makeEl("body"), html = makeEl("html");
  const ls = { ...store }, ss = { ...session };
  const storage = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const replaced = [];
  const els = {};
  const document = {
    head, body, documentElement: html, cookie: "",
    // The page's own boxes exist as blank elements; only the cookie bar starts absent.
    getElementById: (id) => (id === "sf-consent" ? null : (els[id] ||= Object.assign(makeEl("div"), { id }))), querySelector: () => null, querySelectorAll: () => [],
    getElementsByTagName: () => [makeEl("script")], createElement: makeEl, createTextNode: (t) => ({ textContent: t }),
    addEventListener() {}, removeEventListener() {},
  };
  const location = { href: "https://sendfair.africa/" + search, search, pathname: "/", hash: "", hostname: "sendfair.africa", protocol: "https:", origin: "https://sendfair.africa", reload() {} };
  const fetchCalls = [];
  const fetch = async (url) => {
    fetchCalls.push(String(url));
    if (String(url) === "/api/where") {
      if (where === "fail") throw new Error("offline");
      return { ok: true, json: async () => where };
    }
    if (String(url) === "/cdn-cgi/trace") return { ok: true, text: async () => "ip=1.2.3.4\nloc=US\n" };
    return { ok: false, json: async () => null, text: async () => "" };
  };
  const window = {
    SF: { config: { ga4: "G-TEST", gtm: "", clarity: "" }, root: "" },
    document, location, localStorage: storage(ls), sessionStorage: storage(ss), fetch,
    history: { state: null, replaceState: (s, t, u) => replaced.push(u) },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener() {}, removeEventListener() {}, requestIdleCallback: () => 0,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, URL, URLSearchParams,
    navigator: { userAgent: "test", language: "en" }, innerWidth: 1200, scrollY: 0, scrollTo() {},
    IntersectionObserver: class { observe() {} disconnect() {} },
  };
  window.window = window; window.self = window;
  const ctx = vm.createContext(window);
  vm.runInContext(appJs, ctx);
  for (let i = 0; i < 5; i++) await tick();
  const gaLoaded = head.children.some((c) => /googletagmanager\.com\/gtag/.test(c.src || ""));
  const notes = body.children.filter((c) => c.className === "count-note").map((c) => c.textContent);
  return { gaLoaded, ls, ss, replaced, notes, fetchCalls };
}

// Ordinary visitor from Kenya on a mobile network: counted.
let r = await run({ where: { cc: "KE", dc: false } });
assert.equal(r.gaLoaded, true, "a Kenyan mobile visitor is counted");
assert.ok(r.fetchCalls.includes("/api/where"));

// Facebook's link preview from a Meta data centre: not counted, and remembered for the visit.
r = await run({ where: { cc: "US", dc: true } });
assert.equal(r.gaLoaded, false, "a data-centre visit is not counted");
assert.equal(r.ss["sf-dc"], "1");

// UK visitor: needs opt-in first, as before.
r = await run({ where: { cc: "GB", dc: false } });
assert.equal(r.gaLoaded, false, "UK visitors still opt in first");

// /api/where unreachable: falls back to /cdn-cgi/trace (US), counted as before.
r = await run({ where: "fail" });
assert.equal(r.gaLoaded, true, "fallback to the old country check");
assert.ok(r.fetchCalls.includes("/cdn-cgi/trace"));

// Owner switch off: stored, address cleaned, note shown, never counted (even after "Accept").
r = await run({ search: "?sf-count=off", where: { cc: "KE", dc: false } });
assert.equal(r.ls["sf-nocount"], "1");
assert.deepEqual(r.replaced, ["/"]);
assert.match(r.notes[0] || "", /no longer counted/);
assert.equal(r.gaLoaded, false, "the owner's browser is not counted");
r = await run({ where: { cc: "KE", dc: false }, store: { "sf-nocount": "1", "sf-consent": JSON.stringify("all") } });
assert.equal(r.gaLoaded, false, "still not counted on later visits, even with all cookies accepted");

// Owner switch on: counted again.
r = await run({ search: "?sf-count=on", where: { cc: "KE", dc: false }, store: { "sf-nocount": "1" } });
assert.equal(r.ls["sf-nocount"], undefined);
assert.match(r.notes[0] || "", /counted in SendFair's visitor numbers again/);
assert.equal(r.gaLoaded, true);

console.log("visit counting: all checks passed");
