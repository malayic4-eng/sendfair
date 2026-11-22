// Build-cost survey: validation keeps good answers, refuses bad ones, strips links and numbers.
import assert from "node:assert/strict";
import { validate, onRequestPost } from "../functions/api/build-survey.js";
const C = ["kenya", "ghana"];
let r = validate({ country: "kenya", stage: "finished", amount: "4,500,000", currency: "kes", bedrooms: 3, size: 110, year: 2025, includes: ["materials", "labour", "hack"], surprise: "Roof <b>trusses</b> see http://x.com call +254 712 345 678", email: "a@b.co" }, C);
assert.ok(r.ok); assert.equal(r.ok.amount, 4500000); assert.equal(r.ok.currency, "KES");
assert.deepEqual(r.ok.includes, ["materials", "labour"]);
assert.ok(!/http|712/.test(r.ok.surprise) && !/<b>/.test(r.ok.surprise));
assert.ok(validate({ country: "mars", stage: "finished", amount: 1, currency: "KES" }, C).error);
assert.ok(validate({ country: "kenya", stage: "x", amount: 1, currency: "KES" }, C).error);
assert.ok(validate({ country: "kenya", stage: "building", amount: "abc", currency: "KES" }, C).error);
const store = new Map();
const kv = { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); } };
const ctx = (b) => ({ env: { SENDFAIR_KV: kv }, request: new Request("https://x/api/build-survey", { method: "POST", body: JSON.stringify(b), headers: { "CF-Connecting-IP": "1.2.3.4" } }) });
const good = { country: "ghana", stage: "building", amount: "300000", currency: "GHS" };
assert.equal((await onRequestPost(ctx(good), C)).status, 200);
assert.equal((await onRequestPost(ctx(good), C)).status, 429, "one answer per visitor per day");
assert.equal([...store.keys()].filter((k) => k.startsWith("bsurv:")).length, 1);
console.log("build-survey test: all checks passed");
