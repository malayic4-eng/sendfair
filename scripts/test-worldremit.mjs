// Tests for scripts/fetch-worldremit.mjs (keep last quote, skip fresh routes).
import assert from "node:assert/strict";
import { keepPreviousQuotes } from "./fetch-remitly-sendwave.mjs";
import { parseRate, parseFee, staleWorldremitJobs, worldremitJobs, READ_EVERY_H } from "./fetch-worldremit.mjs";

assert.equal(parseRate("1 GBP = 1,874.50 NGN", "GBP", "NGN"), 1874.5);
assert.equal(parseFee("Fee\n\n1.99 GBP"), 1.99);
assert.equal(READ_EVERY_H, 1);

const jobs = worldremitJobs(
  { senders: [{ id: "uk" }, { id: "europe" }], receivers: [{ id: "nigeria" }, { id: "kenya" }] },
  { GBP: 250, EUR: 300 }
);
assert.deepEqual(jobs.map((j) => j.route + " " + j.amount), ["uk-nigeria 250", "uk-kenya 250", "europe-nigeria 300", "europe-kenya 300"]);

const prev = {
  "uk-nigeria": [{ provider: "worldremit", rate: 1874.5, checkedAt: "2026-12-20T22:28:08.761Z" }],
  "uk-kenya": [{ provider: "worldremit", rate: 166.2, checkedAt: "2026-12-20T20:10:00.000Z" }],
};
const due = staleWorldremitJobs(
  [{ route: "uk-nigeria" }, { route: "uk-kenya" }, { route: "uk-ghana" }],
  prev,
  new Date("2026-12-20T22:50:00Z")
);
assert.deepEqual(due.map((j) => j.route), ["uk-kenya", "uk-ghana"]);

const kept = keepPreviousQuotes(prev, {
  "uk-kenya": [{ provider: "worldremit", rate: 166.4, checkedAt: "2026-12-20T22:50:00.000Z" }],
});
assert.equal(kept["uk-nigeria"][0].rate, 1874.5);
assert.equal(kept["uk-kenya"][0].rate, 166.4);
console.log("fetch-worldremit: all tests passed");
