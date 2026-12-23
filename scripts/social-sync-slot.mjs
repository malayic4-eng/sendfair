// Copies what the Worker published at 19:30 Nairobi into data/social/log.json (post ids for the
// weekly report). The publishing scripts do this at the start of each run too; the weekly summary
// runs it first so Sunday's 19:30 posts are in Monday's report. Needs FB_PAGE_ID and FB_PAGE_TOKEN.
import fs from "node:fs";
import { syncFromWorker } from "./social-slot.mjs";

const logPath = "data/social/log.json";
const pageId = process.env.FB_PAGE_ID, token = process.env.FB_PAGE_TOKEN;
const version = process.env.FB_GRAPH_VERSION || "v22.0";
if (!pageId || !token) { console.log("FB_PAGE_ID / FB_PAGE_TOKEN not set; nothing synced."); process.exit(0); }
let pt = token;
try {
  const acc = await fetch(`https://graph.facebook.com/${version}/me/accounts?access_token=${token}`).then((r) => r.json());
  const pg = (acc.data || []).find((x) => String(x.id) === String(pageId));
  if (pg && pg.access_token) pt = pg.access_token;
} catch (e) { console.log("page token lookup:", e.message); }
const log = JSON.parse(fs.readFileSync(logPath, "utf8"));
const record = (a) => { log.attempts.push({ at: new Date().toISOString(), ...a }); };
const n = await syncFromWorker(log, record, { pageId, token: pt });
fs.writeFileSync(logPath, JSON.stringify(log, null, 1) + "\n");
console.log(`Synced ${n} posts the site published at 19:30.`);
