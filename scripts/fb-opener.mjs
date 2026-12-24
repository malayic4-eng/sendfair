// Facebook opener clips (assets/fb-opener), picked by the day's Reel topic (owner's choice, 24 Dec 2026).
// A clip in the money/, house/ or material/ folder, or whose file name starts with "money", "house" or
// "material", opens only Reels on that topic; any other clip ("any day") opens any Reel. The folders
// are there so a clip can be uploaded from a phone without renaming it. On a given day the clips for that topic are used first,
// one per day in turn; with none, the any-day clips in turn; with neither, no opener (normal Reel).
import fs from "node:fs";
import path from "node:path";

export const TOPIC_OF_TEMPLATE = {
  route: "money", "best-vs-average": "money", tip: "money", "rate-move": "money", wallet: "money", "school-fees": "money",
  house: "house",
  material: "material", "quote-check": "material",
};
export const TOPICS = ["money", "house", "material"];

// "money-1.mp4" -> "money", "Materials cement.MOV" -> "material", "opener-1.mp4" -> "" (any day).
// "money/IMG_1234.MOV" -> "money" (folder wins).
export function clipTopic(name) {
  const parts = String(name).toLowerCase().split("/");
  if (parts.length > 1 && TOPICS.includes(parts[0])) return parts[0];
  const base = parts[parts.length - 1];
  return TOPICS.find((t) => base.startsWith(t)) || "";
}

const isClip = (f) => /\.(mp4|mov|m4v)$/i.test(f) && !path.basename(f).startsWith(".");

// Pure: picks one file name from `files` for this date and template, or null.
export function chooseOpener(files, date, template) {
  const clips = files.filter(isClip).sort();
  if (!clips.length) return null;
  const topic = TOPIC_OF_TEMPLATE[template] || "";
  const forTopic = topic ? clips.filter((f) => clipTopic(f) === topic) : [];
  const anyDay = clips.filter((f) => !clipTopic(f));
  const pool = forTopic.length ? forTopic : anyDay;
  if (!pool.length) return null;
  const n = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000) || 0;
  return pool[((n % pool.length) + pool.length) % pool.length];
}

// Clips in the folder itself and in its money/, house/ and material/ folders, as "folder/name".
export function listClips(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  for (const t of TOPICS) {
    const sub = path.join(dir, t);
    if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) out.push(...fs.readdirSync(sub).filter((f) => fs.statSync(path.join(sub, f)).isFile()).map((f) => `${t}/${f}`));
  }
  return out;
}

export function pickOpener(dir, date, template) {
  const f = chooseOpener(listClips(dir), date, template);
  return f ? path.join(dir, ...f.split("/")) : null;
}
