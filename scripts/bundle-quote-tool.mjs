// Builds src/quote-tool.js (the free quote checker's browser script) from src/quote-tool/entry.mjs
// and the Quote Check engine. The bundle is committed, so the site build needs no bundler:
// it expects assets/build-cost.js on the page (window.SFBuild). Run `node scripts/bundle-quote-tool.mjs` after changing the entry or src/quote-check/*.
// test/quote-tool-bundle.test.mjs fails when the committed bundle is out of date.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export async function bundleQuoteTool() {
  const r = await esbuild.build({
    entryPoints: [path.join(ROOT, "src/quote-tool/entry.mjs")],
    bundle: true, format: "iife", target: ["es2017"], minify: true, write: false, legalComments: "none",
    absWorkingDir: ROOT,
    // The page loads assets/build-cost.js (65 KB) anyway, so use its window.SFBuild instead of a second copy.
    plugins: [{ name: "sfbuild-global", setup(b) {
      b.onResolve({ filter: /build-cost\.js$/ }, (a) => ({ path: a.path, namespace: "sfbuild" }));
      b.onLoad({ filter: /.*/, namespace: "sfbuild" }, () => ({ contents: "module.exports = new Proxy({}, { get: function (_, k) { return window.SFBuild[k]; } });", loader: "js" }));
    } }]
  });
  return "/* SendFair free quote checker. Built by scripts/bundle-quote-tool.mjs; do not edit. */\n" + r.outputFiles[0].text;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = await bundleQuoteTool();
  fs.writeFileSync(path.join(ROOT, "src/quote-tool.js"), text);
  console.log(`Wrote src/quote-tool.js (${text.length} bytes)`);
}
