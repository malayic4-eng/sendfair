import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleQuoteTool } from "../scripts/bundle-quote-tool.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
test("the committed free quote checker bundle matches its sources", async () => {
  const committed = fs.readFileSync(path.join(ROOT, "src/quote-tool.js"), "utf8");
  assert.equal(committed, await bundleQuoteTool(), "Run: node scripts/bundle-quote-tool.mjs");
});
