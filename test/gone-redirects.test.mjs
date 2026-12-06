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
