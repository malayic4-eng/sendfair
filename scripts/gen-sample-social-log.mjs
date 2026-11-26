// One-off generator for data/social/log.sample.json (test data: 500 views per post).
import fs from "node:fs";

const templates = ["route", "house", "best-vs-average", "tip", "rate-move"];
const routes = ["uk-nigeria", "uk-ghana", "uk-kenya", "us-nigeria", "canada-nigeria"];
const attempts = [];
let i = 0;
for (let d = 12; d <= 25; d++) {
  const date = `2026-11-${String(d).padStart(2, "0")}`;
  const template = templates[i % templates.length];
  const route = routes[i % routes.length];
  const [from, to] = route.split("-");
  const base = (platform, ref, type) => ({
    at: `${date}T08:00:00Z`, date, template, route, platform, type, status: "posted",
    idem: `sample-${platform}-${date}-${type}`,
    link: `https://sendfair.africa/send-money/${from}-to-${to}/?ref=${ref}`,
    postId: `sample-${platform}-${date}-${type}`,
    plays: 500, reach: 500, sample: true
  });
  for (const [platform, ref] of [["instagram", "ig"], ["facebook", "fb"], ["tiktok", "tt"]]) {
    attempts.push(base(platform, ref, "reel"));
  }
  const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (wd === 2 || wd === 5) {
    for (const [platform, ref] of [["instagram", "ig"], ["facebook", "fb"]]) {
      attempts.push(base(platform, ref, "image"));
    }
  }
  i++;
}
fs.writeFileSync("data/social/log.sample.json", JSON.stringify({
  sample: true,
  note: "Test data only: every post has 500 views and 500 reach. The production data/social/log.json is untouched.",
  attempts
}, null, 1) + "\n");
console.log(`${attempts.length} sample posts, 500 views each`);
