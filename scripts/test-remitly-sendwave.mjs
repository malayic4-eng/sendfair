// Tests for scripts/fetch-remitly-sendwave.mjs (parsing, route choice, sanity check).
import assert from "node:assert/strict";
import { parseRemitly, parseSendwave, pickJobs, sane, buildQuote, SEND, isDue, staleJobs, keepPreviousQuotes } from "./fetch-remitly-sendwave.mjs";

// Remitly: standard base_rate, never the promotional rate; fee before a first-transfer discount.
const rm = { estimate: { exchange_rate: { base_rate: "1874.35", promotional_exchange_rate: "1906.21" }, fee: { total_fee_amount: "1.99" }, discount: { fee_discount_amount: "1.99" }, pay_in_method: "DEBIT" } };
assert.deepEqual(parseRemitly(rm), { rate: 1874.35, fee: 1.99, payIn: "DEBIT" });
// Real answers from Remitly's UK page, 18 Dec 2026: Uganda shows "Fee 0.99, Fee discount -0.99"; Nigeria at 250 shows "Zero fees".
assert.equal(parseRemitly({ estimate: { exchange_rate: { base_rate: "5368.12" }, fee: { total_fee_amount: "0.99" }, discount: { fee_discount_amount: "0.99" } } }).fee, 0.99);
assert.equal(parseRemitly({ estimate: { exchange_rate: { base_rate: "1907.91" }, fee: { total_fee_amount: "0.00" }, discount: { fee_discount_amount: null } } }).fee, 0);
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
for (const j of ["remitly uk-nigeria 250", "remitly us-zambia 300", "sendwave uk-kenya 250", "sendwave uk-nigeria 250", "sendwave uk-zimbabwe 250", "remitly canada-cameroon 250"]) assert.ok(jobs.includes(j), j);
assert.ok(!jobs.includes("remitly uk-kenya 250"), "feed-covered Remitly is not re-read");
assert.ok(!jobs.some((j) => j.startsWith("sendwave australia-")), "Sendwave doesn't send from Australia");
assert.equal(new Set(jobs).size, jobs.length, "no duplicate jobs");
assert.equal(SEND.australia.swLocale, null);
// Quote keeps the previous payout and country, and is marked automatic.
const q = buildQuote({ provider: "remitly", amount: 250 }, { rate: 766.63, fee: 0 }, { payout: ["mobile", "bank"], country: "SN" }, "2026-11-24T10:00:00Z");
assert.equal(q.source, "scrape");
const q2 = buildQuote({ provider: "sendwave", amount: 250, r: { iso2: "ci" } }, { rate: 760, fee: 0 }, null, "2026-11-24T10:00:00Z");
assert.equal(q2.country, "CI"); assert.deepEqual(q2.payout, []); assert.deepEqual(q.payout, ["mobile", "bank"]); assert.equal(q.country, "SN"); assert.equal(q.refAmount, 250);
console.log("fetch-remitly-sendwave: all tests passed");
// Reading is due by age of the last reading, not by the hour a (possibly late) run starts.
assert.equal(isDue("2026-11-29T06:10:00Z", new Date("2026-11-29T16:00:00Z")), false);
assert.equal(isDue("2026-11-29T06:10:00Z", new Date("2026-11-29T17:20:00Z")), true);
assert.equal(isDue(undefined, new Date()), true);
// A failed Remitly read must keep the previous scrape, and that missing/old route is retried.
const kept = keepPreviousQuotes(
  { "uk-nigeria": [{ provider: "remitly", checkedAt: "2026-12-20T06:29:11.516Z", rate: 1902.95 }, { provider: "sendwave", checkedAt: "2026-12-20T06:29:14.766Z", rate: 1874.5 }] },
  { "uk-nigeria": [{ provider: "sendwave", checkedAt: "2026-12-20T18:32:00.579Z", rate: 1874.5 }] }
);
assert.equal(kept["uk-nigeria"].find((q) => q.provider === "remitly").rate, 1902.95);
assert.equal(kept["uk-nigeria"].find((q) => q.provider === "sendwave").checkedAt, "2026-12-20T18:32:00.579Z");
const retry = staleJobs(
  [{ provider: "remitly", route: "uk-nigeria" }, { provider: "sendwave", route: "uk-nigeria" }],
  kept,
  new Date("2026-12-20T19:00:00Z")
);
assert.deepEqual(retry.map((j) => j.provider + " " + j.route), ["remitly uk-nigeria"]);
// A quote read two hours ago is still fresh: the next run must not scrape it again.
assert.deepEqual(
  staleJobs(
    [{ provider: "sendwave", route: "uk-nigeria" }],
    kept,
    new Date("2026-12-20T20:32:00Z")
  ).map((j) => j.provider + " " + j.route),
  []
);
