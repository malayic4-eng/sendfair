// Service carousels and the weekly Reel calendar: right topic per weekday, 3–10 slides, no missing
// figures, captions with the follow line, the link in every caption and first comment.
import { buildCarouselPlan, CAROUSEL_WEEK } from "./social-carousel.mjs";
import { buildPlan, WEEK_PLAN } from "./social-content.mjs";
import fs from "node:fs";
const schedule = JSON.parse(fs.readFileSync("data/social/schedule.json", "utf8"));
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.error("FAIL: " + m); } };
const days = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-12-03", "2026-12-10", "2026-12-05"];
for (const d of days) {
  const p = buildCarouselPlan(new Date(d + "T06:00:00Z"));
  const wd = new Date(d + "T12:00:00Z").getUTCDay();
  if (![2, 4, 6].includes(wd)) { ok(!p, `${d}: no carousel on this weekday`); continue; }
  ok(p, `${d}: carousel planned`);
  if (!p) continue;
  const total = p.slides.length + 2 + (p.insight ? 1 : 0);
  ok(total >= 3 && total <= 10, `${d} ${p.topic}: ${total} slides within 3–10`);
  const text = JSON.stringify(p);
  ok(!/undefined|NaN|null,"title"/.test(text), `${d} ${p.topic}: no undefined or NaN`);
  ok(p.captions.instagram.includes("sendfair.africa/follow"), `${d} ${p.topic}: Instagram follow line`);
  // Facebook (22 Dec 2026): no share/follow ask while schedule.fbShareFollowLines is false.
  ok(schedule.fbShareFollowLines === false ? !p.captions.facebook.includes("sendfair.africa/follow") && !p.captions.facebook.includes("Share this") : p.captions.facebook.includes("sendfair.africa/follow"), `${d} ${p.topic}: Facebook share/follow lines follow the schedule`);
  ok(/https:\/\/sendfair\.africa\/\S*\?ref=ig/.test(p.captions.instagram), `${d} ${p.topic}: Instagram caption carries the ?ref=ig link`);
  ok(p.comments && p.comments.facebook.includes("?ref=fb") && p.comments.instagram.includes("?ref=ig"), `${d} ${p.topic}: first comments carry the link`);
  // Facebook link: in the first comment only while schedule.fbLinkInComment is true, else in the caption.
  ok(schedule.fbLinkInComment === true ? !/https?:\/\//.test(p.captions.facebook) && p.captions.facebook.includes("first comment") : p.captions.facebook.includes("https://sendfair.africa/"), `${d} ${p.topic}: Facebook caption link follows the schedule`);
  ok(!/-(\w+)$/.test(p.route) || !["kenya", "nigeria", "ghana"].includes(p.route.split("-")[1]), `${d}: carousel never takes a Reel country turn`);
}
ok(buildCarouselPlan(new Date("2026-12-03T06:00:00Z")).topic !== buildCarouselPlan(new Date("2026-12-10T06:00:00Z")).topic, "December Thursdays alternate flying home and Christmas");
ok(buildCarouselPlan(new Date("2026-11-28T06:00:00Z")).topic !== buildCarouselPlan(new Date("2026-12-05T06:00:00Z")).topic, "Saturdays alternate stage payments and the checklist");
ok(Object.keys(CAROUSEL_WEEK).join() === "tue,thu,sat", "carousels on Tue, Thu, Sat");
for (const d of days.slice(0, 7)) {
  const p = buildPlan(new Date(d + "T12:00:00Z"));
  ok(p && p.reel && p.reel.numbers.length >= 2, `${d}: Reel planned`);
  if (!p) continue;
  const allowed = [...WEEK_PLAN[p.weekday], "route"];
  ok(allowed.includes(p.template), `${d} (${p.weekday}): ${p.template} is one of ${allowed.join("/")}`);
  ok(!p.carousel, `${d}: the Reel run never posts a carousel`);
  ok(!JSON.stringify(p.reel.numbers).includes("NaN"), `${d}: Reel numbers are real`);
}
console.log(`social-carousel test: ${n - fails.length}/${n} checks passed`);
if (fails.length) process.exit(1);
