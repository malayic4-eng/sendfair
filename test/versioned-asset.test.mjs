// A cached /assets/*.css or *.js URL must never keep bytes that don't match its ?v= hash
// (24 Dec 2026: a deploy left the old style file cached under the new ?v= near Nairobi).
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { versionedAsset } from "../src/versioned-asset.mjs";

const body = "body{color:red}";
const v = crypto.createHash("sha256").update(body).digest("hex").slice(0, 10);
const env = (status = 200) => ({ ASSETS: { fetch: async () => new Response(status === 304 ? null : body, { status, headers: { "Content-Type": "text/css" } }) } });
const call = (q, opts, e = env()) => { const url = new URL("https://sendfair.africa/assets/style.css" + q); return versionedAsset(new Request(url, opts), e, url); };

test("matching ?v= keeps the year-long cache and the bytes", async () => {
  const r = await call("?v=" + v);
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(r.headers.get("X-SendFair-Asset"), null);
  assert.equal(await r.text(), body);
});

test("a ?v= that names other bytes is sent with no-store", async () => {
  const r = await call("?v=0123456789");
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.equal(r.headers.get("X-SendFair-Asset"), "version-mismatch");
  assert.equal(await r.text(), body);
});

test("no ?v=, HEAD and 304 pass through unchanged", async () => {
  assert.equal((await call("")).headers.get("X-SendFair-Asset"), null);
  assert.equal((await call("?v=0123456789", { method: "HEAD" })).headers.get("Cache-Control"), null);
  assert.equal((await call("?v=0123456789", {}, env(304))).status, 304);
});
