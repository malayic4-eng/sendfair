// Missing old pages (Search Console "Not found (404)", Nov–Dec 2026) must send visitors to a live page.
import test from "node:test";
import assert from "node:assert/strict";
import { goneTarget } from "../src/gone-redirects.mjs";

test("old compare pages go to the send-money route, then the receiver hub", () => {
  assert.deepEqual(goneTarget("/compare/moneygram-vs-skrill/europe-to-drc"), [
    "/send-money/europe-to-drc/", "/send-money-to/drc/", "/send-money-to/"
  ]);
  assert.deepEqual(goneTarget("/compare/worldremit-vs-westernunion/australia-to-zimbabwe/")[0], "/send-money/australia-to-zimbabwe/");
});

test("old currency-pair pages go to the rates index", () => {
  assert.deepEqual(goneTarget("/rates/kwd-to-mad/"), ["/rates/"]);
  assert.deepEqual(goneTarget("/rates/bhd-to-zmw"), ["/rates/"]);
});

test("old French rate pages keep their own fallback", () => {
  assert.deepEqual(goneTarget("/fr/rates/gbp-to-xaf/"), ["/rates/gbp-to-xaf/", "/fr/"]);
});

test("old send-money pages go to the receiver hub", () => {
  assert.deepEqual(goneTarget("/send-money/bahrain-to-senegal/"), ["/send-money-to/senegal/", "/send-money-to/"]);
  assert.deepEqual(goneTarget("/send-money/saudi-to-ethiopia/")[0], "/send-money-to/ethiopia/");
  assert.deepEqual(goneTarget("/fr/send-money/us-to-morocco/")[0], "/fr/send-money-to/morocco/");
});

test("live-looking or unrelated paths are not redirected", () => {
  assert.equal(goneTarget("/send-money-to/kenya/"), null);
  assert.equal(goneTarget("/compare/"), null);
  assert.equal(goneTarget("/rates/"), null);
});

// Pruned families (23 Dec 2026): these pages are no longer built, so their old addresses must still land somewhere.
test("old amount pages go to the route page with that amount", () => {
  assert.deepEqual(goneTarget("/send-money/uk-to-kenya/500/"), ["/send-money/uk-to-kenya/?amount=500", "/send-money-to/"]);
  assert.deepEqual(goneTarget("/send-money/us-to-ghana/1000")[0], "/send-money/us-to-ghana/?amount=1000");
});

test("old head-to-head pages go to the first provider's review", () => {
  assert.deepEqual(goneTarget("/compare/wise-vs-remitly/"), ["/providers/wise/", "/send-money-to/"]);
});

test("old monthly route guides go to the route page", () => {
  assert.deepEqual(goneTarget("/guides/best-way-to-send-money/uk-to-kenya/")[0], "/send-money/uk-to-kenya/");
  assert.deepEqual(goneTarget("/guides/best-way-to-send-money/"), ["/guides/send-money/", "/guides/"]);
});

test("old question pages go to their route or house page", () => {
  const questions = [
    { slug: "can-r100000-build-a-house-southafrica", topic: "build", country: "southafrica" },
    { slug: "best-way-uk-kenya", topic: "send", country: "kenya", sender: "uk" }
  ];
  assert.deepEqual(goneTarget("/questions/can-r100000-build-a-house-southafrica/", { questions })[0], "/cost-to-build/southafrica/");
  assert.deepEqual(goneTarget("/questions/best-way-uk-kenya/", { questions })[0], "/send-money/uk-to-kenya/");
  assert.deepEqual(goneTarget("/questions/unknown/", { questions }), ["/guides/"]);
  assert.deepEqual(goneTarget("/questions/"), ["/guides/"]);
});

test("live route pages are not caught by the amount rule", () => {
  assert.equal(goneTarget("/send-money-to/kenya/"), null);
  assert.equal(goneTarget("/guides/send-money/us-remittance-tax/"), null);
});
