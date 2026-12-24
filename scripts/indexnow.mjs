// Tells Bing (and other IndexNow search engines: Yandex, Seznam, Naver) about pages that changed, so they get
// crawled quickly. The key file is served at /<key>.txt to prove ownership.
// Run once a day by .github/workflows/indexnow.yml (and on demand).
// Bing Webmaster Tools (December 2026) warned against "batch mode", sending every URL at once. So this sends
// only the pages whose sitemap lastmod is today or yesterday (UTC), in small groups with a pause between them.
// `node scripts/indexnow.mjs --all` still sends every page, for a one-off resubmission.
const KEY = "058640bd53ad01bd934b671764bc57dd";
const HOST = "sendfair.africa";
const GROUP = 25;
const PAUSE_MS = 3000;
const all = process.argv.includes("--all");
const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const entries = [...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => ({ url: m[1], lastmod: m[2] || "" }));
if (!entries.length) { console.log("No URLs found in the sitemap"); process.exit(1); }
const day = (offset) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
const since = day(1);
const urls = all ? entries.map((e) => e.url) : entries.filter((e) => e.lastmod && e.lastmod >= since).map((e) => e.url);
console.log(`Sitemap: ${entries.length} URLs, ${urls.length} ${all ? "(all)" : `changed since ${since}`}`);
if (!urls.length) { console.log("Nothing changed, nothing to send."); process.exit(0); }
let sent = 0;
for (let i = 0; i < urls.length; i += GROUP) {
  const urlList = urls.slice(i, i + GROUP);
  const res = await fetch("https://www.bing.com/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList })
  });
  const body = (await res.text()).slice(0, 300);
  console.log(`IndexNow group ${i / GROUP + 1}: ${urlList.length} URLs, response ${res.status} ${res.statusText} ${body}`);
  // Bing answers 403 SiteVerificationNotCompleted while it is still checking a new key. That is a wait, not a fault,
  // so the job passes and tries again tomorrow. Any other error still fails the job.
  if (res.status === 403 && body.includes("SiteVerificationNotCompleted")) {
    console.log("::notice::Bing is still verifying the IndexNow key. Nothing to fix; it will retry tomorrow.");
    process.exit(0);
  }
  if (res.status >= 400) process.exit(1);
  sent += urlList.length;
  if (i + GROUP < urls.length) await new Promise((r) => setTimeout(r, PAUSE_MS));
}
console.log(`IndexNow: sent ${sent} changed URLs in ${Math.ceil(sent / GROUP)} groups`);
