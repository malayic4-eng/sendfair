// Checks whether the house-building price data is due for its monthly review.
// Tells the workflow (step output due=true/false) whether data/build-costs.json's "nextReview"
// date has passed, so it can open a reminder issue. A due review is not an error, so this only
// fails when the date can't be read. This automates the *reminder*; the actual price refresh
// is a short human/curation task (the prices come from published lists, not a live feed).
import fs from "node:fs";

const bc = JSON.parse(fs.readFileSync("data/build-costs.json", "utf8"));
const next = new Date(bc.nextReview + "T00:00:00Z");
const today = new Date().toISOString().slice(0, 10);
const todayStart = new Date(today + "T00:00:00Z");

console.log(`House prices — updated ${bc.updated}, next review ${bc.nextReview} (today ${today}).`);
if (Number.isNaN(next.getTime())) {
  console.error(`data/build-costs.json has no valid "nextReview" date (found: ${bc.nextReview}).`);
  process.exit(1);
}
const due = next < todayStart;
console.log(due ? "OVERDUE: house prices need their monthly refresh." : "Not due yet.");
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${due}\n`);
