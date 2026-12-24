// Pins today's figures card (the same numbers as the Reel) to Pinterest (people search Pinterest for house plans and building costs, and
// pins keep sending visitors for months). Building content goes to the "Building a house in Africa"
// board, money content to "Sending money to Africa"; boards are created on first use.
// Needs GitHub secrets PINTEREST_APP_ID, PINTEREST_APP_SECRET and PINTEREST_REFRESH_TOKEN (a refresh
// token lasts a year and is swapped for a short access token on every run). Without them it does nothing.
// Runs after the R2 upload in social-reels.yml; the pin image is <R2_PUBLIC_BASE>/social/<date>/image.png (4:5, with the figures).
import fs from "node:fs";

const API = "https://api.pinterest.com/v5";
const { PINTEREST_APP_ID: id, PINTEREST_APP_SECRET: secret, PINTEREST_REFRESH_TOKEN: refresh, R2_PUBLIC_BASE: base, DRY_RUN } = process.env;
const BUILDING = new Set(["house", "material", "quote-check"]);
const BOARDS = {
  building: { name: "Building a house in Africa: real costs", description: "What it really costs to build a house in Kenya, Nigeria, Ghana and across Africa: house prices, cement, steel and roofing costs, and how to check a builder's quote. From SendFair (sendfair.africa)." },
  money: { name: "Sending money to Africa", description: "Which money transfer service pays your family the most in 17 African countries, checked daily. Tips to send money home for less. From SendFair (sendfair.africa)." }
};

export function pinFor(plan, mediaBase) {
  const reel = plan && plan.reel;
  if (!reel || !reel.captions) return null;
  const building = BUILDING.has(plan.template);
  const yt = reel.captions.youtube || {};
  const title = String(yt.title || reel.hook || "").replace(/\s*#Shorts\s*$/i, "").replace(/[<>]/g, "").slice(0, 100);
  const link = String((reel.links && (reel.links.youtube || reel.links.facebook)) || "https://sendfair.africa/").replace(/ref=[a-z]+/, "ref=pin");
  const nums = (reel.numbers || []).slice(0, 4).map((n) => `${n.label}: ${n.value}`).join(". ");
  const description = `${reel.hook}${nums ? " " + nums + "." : ""} ${building ? "Price your own build" : "Compare your own amount"} at sendfair.africa.`.replace(/[<>]/g, "").slice(0, 500);
  return {
    board: building ? "building" : "money",
    pin: { title, description, link, alt_text: `${reel.hook} SendFair card with the figures, checked today.`.slice(0, 500), media_source: { source_type: "image_url", url: `${String(mediaBase).replace(/\/+$/, "")}/social/${plan.date}/image.png` } }
  };
}

async function api(path, token, init = {}) {
  const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Pinterest ${path} HTTP ${res.status}: ${j.message || JSON.stringify(j).slice(0, 200)}`);
  return j;
}

async function accessToken() {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }).toString()
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`Pinterest token refresh failed (HTTP ${res.status}): ${j.message || "no details"}. Make a new refresh token in the Pinterest developer portal.`);
  return j.access_token;
}

async function boardId(token, key) {
  const want = BOARDS[key];
  let bookmark = "";
  for (let i = 0; i < 5; i++) {
    const j = await api(`/boards?page_size=100${bookmark ? "&bookmark=" + encodeURIComponent(bookmark) : ""}`, token);
    const hit = (j.items || []).find((b) => b.name === want.name);
    if (hit) return hit.id;
    if (!j.bookmark) break;
    bookmark = j.bookmark;
  }
  const b = await api("/boards", token, { method: "POST", body: JSON.stringify({ name: want.name, description: want.description, privacy: "PUBLIC" }) });
  console.log(`pinterest: created board "${want.name}"`);
  return b.id;
}

async function main() {
  if (!id || !secret || !refresh) { console.log("pinterest: not set up (PINTEREST_APP_ID / PINTEREST_APP_SECRET / PINTEREST_REFRESH_TOKEN missing); skipped"); return; }
  // Every post goes out at 19:30 Nairobi (owner, 23 Dec 2026). Pinterest has no scheduling in this
  // setup, so it only pins from a run at or after 19:30; earlier runs skip it.
  { const { mode } = await import("./social-slot.mjs"); const d = JSON.parse(fs.readFileSync("data/social/plan.json", "utf8")).date; if (mode(d, 0) !== "now") { console.log("pinterest: before 19:30 Nairobi; not pinned from this run"); return; } }
  if (!base) { console.log("pinterest: R2_PUBLIC_BASE missing; skipped"); return; }
  const plan = JSON.parse(fs.readFileSync("data/social/plan.json", "utf8"));
  const p = pinFor(plan, base);
  if (!p) { console.log("pinterest: no Reel today; skipped"); return; }
  if (DRY_RUN === "1") { console.log("pinterest (dry run):", JSON.stringify(p)); return; }
  const token = await accessToken();
  const board_id = await boardId(token, p.board);
  const pin = await api("/pins", token, { method: "POST", body: JSON.stringify({ board_id, ...p.pin }) });
  console.log(`pinterest: pinned ${pin.id} to ${BOARDS[p.board].name}: ${p.pin.title}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Never fail the Reel workflow over Pinterest.
  main().catch((e) => { console.log("pinterest failed:", e.message); });
}
