// Tests for scripts/fetch-remitly-sendwave.mjs (parsing, route choice, sanity check).
import assert from "node:assert/strict";
import { parseRemitly, parseSendwave, pickJobs, sane, buildQuote, SEND } from "./fetch-remitly-sendwave.mjs";

// Remitly: standard base_rate, never the promotional rate; fee before a first-transfer discount.
const rm = { estimate: { exchange_rate: { base_rate: "1874.35", promotional_exchange_rate: "1906.21" }, fee: { total_fee_amount: "0.00" }, discount: { fee_discount_amount: "1.99" }, pay_in_method: "DEBIT" } };
assert.deepEqual(parseRemitly(rm), { rate: 1874.35, fee: 1.99, payIn: "DEBIT" });
assert.equal(parseRemitly([{ error_key: "NOT_ALLOWED" }]), null);
// Sendwave: baseExchangeRate, not the intro (effective) rate.
assert.deepEqual(parseSendwave({ baseExchangeRate: "167.75433", effectiveExchangeRate: "168.60021", baseFeeAmount: "0.00" }), { rate: 167.75433, fee: 0 });
assert.equal(parseSendwave({ code: "rate-limited" }), null);
// Sanity: >2% above or >12% below mid is rejected.
assert.equal(sane(1874, 1869.58), true);
assert.equal(sane(1920, 1869.58), false);
assert.equal(sane(1600, 1869.58), false);
// Jobs: hand-checked Remitly/Sendwave quotes only; feed quotes skipped; no Sendwave from Australia.
const qf = { quotes: {
  "uk-nigeria": [{ provider: "remitly" }, { provider: "sendwave" }, { provider: "wise", source: "wise-feed" }],
  "uk-kenya": [{ provider: "remitly", source: "wise-feed" }, { provider: "sendwave" }],
  "australia-ghana": [{ provider: "sendwave" }],
  "europe-ghana": [{ provider: "remitly" }],
} };
const jobs = pickJobs(qf, { GBP: 250, USD: 300 }).map((j) => j.provider + " " + j.route + " " + j.amount);
assert.deepEqual(jobs.sort(), ["remitly uk-nigeria 250", "remitly us-zambia 300", "sendwave uk-kenya 250", "sendwave uk-nigeria 250"]);
assert.equal(SEND.australia.swLocale, null);
// Quote keeps the previous payout and country, and is marked automatic.
const q = buildQuote({ provider: "remitly", amount: 250 }, { rate: 766.63, fee: 0 }, { payout: ["mobile", "bank"], country: "SN" }, "2026-11-24T10:00:00Z");
assert.equal(q.source, "scrape"); assert.deepEqual(q.payout, ["mobile", "bank"]); assert.equal(q.country, "SN"); assert.equal(q.refAmount, 250);
console.log("fetch-remitly-sendwave: all tests passed");
