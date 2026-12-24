// Checks how the Facebook opener clip is picked (scripts/fb-opener.mjs). No ffmpeg needed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chooseOpener, pickOpener, clipTopic, TOPIC_OF_TEMPLATE } from "./fb-opener.mjs";

let fails = 0;
const eq = (got, want, msg) => { if (got !== want) { fails++; console.error(`FAIL: ${msg}: got ${got}, want ${want}`); } else console.log(`ok: ${msg}`); };

// Every template in the schedule has a topic, so no Reel falls through by mistake.
const schedule = JSON.parse(fs.readFileSync("data/social/schedule.json", "utf8"));
for (const t of schedule.templates) eq(Boolean(TOPIC_OF_TEMPLATE[t]), true, `template ${t} has a topic`);

eq(clipTopic("money-1.mp4"), "money", "money- prefix");
eq(clipTopic("Money opener.MOV"), "money", "capital letters and spaces");
eq(clipTopic("materials-cement.mov"), "material", "materials- counts as material");
eq(clipTopic("house_2.m4v"), "house", "house_ prefix");
eq(clipTopic("opener-1.mp4"), "", "no prefix = any day");
eq(clipTopic("IMG_1234.MOV"), "", "phone camera name = any day");
eq(clipTopic("money/IMG_1234.MOV"), "money", "money folder");
eq(clipTopic("material/IMG_9.mp4"), "material", "material folder");
eq(clipTopic("house/money-1.mp4"), "house", "folder wins over the name");

const all = ["README.md", "money-1.mp4", "money-2.mp4", "house-1.mov", "opener-1.mp4", "opener-2.mp4", ".hidden.mp4"];
const d = "2026-12-25", d2 = "2026-12-26";
// Topic clips first.
eq(chooseOpener(all, d, "route").startsWith("money-"), true, "money day uses a money clip");
eq(chooseOpener(all, d, "wallet").startsWith("money-"), true, "wallet day uses a money clip");
eq(chooseOpener(all, d, "house"), "house-1.mov", "house day uses the house clip");
// Rotates within the topic from day to day.
eq(chooseOpener(all, d, "route") !== chooseOpener(all, d2, "route"), true, "money clips rotate daily");
// No clip for the topic: any-day clips, never another topic's.
const mat = chooseOpener(all, d, "material");
eq(mat === "opener-1.mp4" || mat === "opener-2.mp4", true, "material day without material clips uses an any-day clip");
eq(chooseOpener(all, d, "quote-check").startsWith("opener-"), true, "quote-check falls back to any-day");
eq(chooseOpener(["money-1.mp4"], d, "house"), null, "only another topic's clip: no opener");
// Unknown template: any-day clips only.
eq(chooseOpener(all, d, "something-new").startsWith("opener-"), true, "unknown template uses any-day clips");
// Old behaviour kept for clips with no prefix.
eq(chooseOpener(["a.mp4", "b.mp4"], d, "house") !== chooseOpener(["a.mp4", "b.mp4"], d2, "house"), true, "any-day clips still rotate");
eq(chooseOpener(["README.md"], d, "route"), null, "no clips: no opener");
eq(chooseOpener([], d, "route"), null, "empty folder: no opener");

// pickOpener reads a real folder (and its topic folders) and returns a full path.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fbop-"));
for (const t of ["money", "house", "material"]) { fs.mkdirSync(path.join(tmp, t)); fs.writeFileSync(path.join(tmp, t, "README.md"), "x"); }
fs.writeFileSync(path.join(tmp, "README.md"), "x");
eq(pickOpener(tmp, d, "route"), null, "only READMEs: no opener");
fs.writeFileSync(path.join(tmp, "money-1.mp4"), "x");
eq(pickOpener(tmp, d, "route"), path.join(tmp, "money-1.mp4"), "pickOpener returns the path");
eq(pickOpener(tmp, d, "house"), null, "house day with only a money clip: no opener");
fs.writeFileSync(path.join(tmp, "house", "IMG_0001.MOV"), "x");
eq(pickOpener(tmp, d, "house"), path.join(tmp, "house", "IMG_0001.MOV"), "clip in the house folder opens a house Reel");
eq(pickOpener(tmp, d, "material"), null, "material day with no material or any-day clip: no opener");
fs.writeFileSync(path.join(tmp, "IMG_0002.MOV"), "x");
eq(pickOpener(tmp, d, "material"), path.join(tmp, "IMG_0002.MOV"), "any-day clip at the top opens a material Reel");
eq(pickOpener(path.join(tmp, "missing"), d, "route"), null, "missing folder: no opener");
fs.rmSync(tmp, { recursive: true, force: true });

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log("fb-opener: all checks passed");
