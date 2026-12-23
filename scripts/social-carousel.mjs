// Service carousels (owner's plan, 21 Nov 2026): on Tuesday, Thursday and Saturday at about 11:00
// Nairobi, Instagram and Facebook get a swipe-through post about a service other than money
// transfers, on top of the daily Reel (also about 11:00).
//   Tue  buying land safely (Kenya, Nigeria, Ghana in turn)
//   Thu  flying home (from 1 to 24 December, every other week: sending money home for Christmas)
//   Sat  paying your builder in stages, every other week the free building-from-abroad checklist
// Every figure comes from the same data as the site (build-costs, quotes, land guides, checklist).
//
//   node scripts/social-carousel.mjs             plan + render into data/social/carousels/<date>/
//   node scripts/social-carousel.mjs --publish   post the rendered carousel (DRY_RUN=1: log only)
// FORCE_TOPIC=land|fly-home|christmas|stage-payments|checklist renders that topic on any day.
import fs from "node:fs";
import { mergeScraped } from "./merge-scraped.mjs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { postDate, rotationState, countryOfRoute } from "./social-content.mjs";
import { mode, slotTime, nairobiClock, now as clockNow, sleepUntil, queueToWorker, syncFromWorker, FB_LEAD_MS, QUEUE_LEAD_MS, MAX_WAIT_MS } from "./social-slot.mjs";

const require = createRequire(import.meta.url);
const R = require("../src/rank.js");
const BC = require("../src/build-cost.js");
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const config = read("config.json");
const corridors = read("data/corridors.json");
const buildCosts = read("data/build-costs.json");
const midmarket = read("data/midmarket.json");
const quotes = mergeScraped(read("data/quotes.json"), process.cwd());
const providers = read("data/providers.json").providers;
const schedule = read("data/social/schedule.json");
const tags = read("data/social/hashtags.json");
const LAND = read("data/land-guides.json");
const CHECKLIST = read("data/checklist.json");
const STAGES = read("data/build-stages.json");
const FEES = read("data/school-fees.json");
let feed = { routes: {} };
try { feed = read("data/wise-feed.json"); } catch {}
const site = (config.siteUrl || "https://sendfair.africa").replace(/\/$/, "");
const pmap = Object.fromEntries(providers.map((p) => [p.id, p]));
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const FOLLOW = "Follow us everywhere: sendfair.africa/follow";

export const CAROUSEL_WEEK = { tue: ["land"], thu: ["fly-home", "christmas"], sat: ["stage-payments", "checklist"] };
export const TOPIC_SERIES = {
  land: { name: "Buying land safely", emoji: "🗺️" },
  "fly-home": { name: "Book a flight", emoji: "✈️" },
  christmas: { name: "Home for Christmas", emoji: "🎄" },
  "stage-payments": { name: "Pay your builder in stages", emoji: "🧱" },
  checklist: { name: "Free checklist", emoji: "✅" },
  "school-fees": { name: "January school fees", emoji: "🎒" }
};
const ROT3 = ["kenya", "nigeria", "ghana"];
const money = (v, cur) => `${cur} ${Math.round(v).toLocaleString("en")}`;
const SYM = { GBP: "£", USD: "$", CAD: "C$", AUD: "A$", EUR: "€" };
const sendMoney = (v, cur) => `${SYM[cur] || cur + " "}${Number(v).toLocaleString("en")}`;
const hashtagsFor = (id, extra = []) => [...(tags.generic || []), ...(tags[id] || []), ...extra].slice(0, 5).join(" ");
const weekNo = (date) => Math.floor(Date.UTC(...date.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0))) / (7 * 86400000));

function topicFor(date) {
  if (process.env.FORCE_TOPIC) return process.env.FORCE_TOPIC;
  const wd = WD[new Date(date + "T12:00:00Z").getUTCDay()];
  const opts = (schedule.carouselWeek || CAROUSEL_WEEK)[wd];
  if (!opts || !opts.length) return null;
  const wk = weekNo(date);
  // January campaign (22 Nov 2026): 1–20 January, Saturday's carousel is school fees.
  if (wd === "sat" && date.slice(5) >= "01-01" && date.slice(5) <= "01-20") return "school-fees";
  if (wd === "thu") { const [, m, d] = date.split("-").map(Number); return m === 12 && d <= 24 && wk % 2 ? "christmas" : "fly-home"; }
  return opts[wk % opts.length];
}

// The carousel follows the day's Reel country (owner's rule: countries take turns), so it never
// repeats a country out of turn. Before the Reel is logged, the next country due in the rotation.
function dayCountry(date) {
  let log = { attempts: [] };
  try { log = read("data/social/log.json"); } catch {}
  const today = (log.attempts || []).find((a) => a.date === date && a.type === "reel" && a.status === "posted" && countryOfRoute(a.route));
  return today ? countryOfRoute(today.route) : rotationState().order[0];
}
function bestToday(sid, cid) {
  const s = corridors.senders.find((x) => x.id === sid), r = corridors.receivers.find((x) => x.id === cid);
  if (!s || !r) return null;
  const route = `${sid}-${cid}`, amount = config.defaultAmounts[s.currency] || 250;
  const rows = R.rank({ ...R.routeOpts(corridors, feed, route), list: (quotes.quotes || {})[route] || [], providers: pmap, amount, payout: "all", mid: R.midRate(midmarket, s.currency, r.currency), now: Date.now(), staleH: config.staleAfterHours || 36, hideH: config.hideAfterHours || 72 }).filter((x) => !x.stale);
  return rows.length ? { s, r, amount, top: rows[0] } : null;
}

// Each topic returns: hook, pill, slides [{kind:"row",label,value} | {kind:"point",title,text}], an
// optional insight, the CTA texts, the caption body, link path and the first-comment question.
function buildTopic(topic, date) {
  const wk = weekNo(date);
  if (topic === "land") {
    // Land guides exist for Kenya, Nigeria and Ghana: today's country if it has one, else in turn.
    const dc = dayCountry(date);
    const cid = LAND[dc] ? dc : ROT3[wk % 3];
    const g = LAND[cid];
    if (!g) return null;
    return {
      cid, hook: `Buying land in ${g.name} from abroad? ${g.steps.length} checks first`, pill: "BEFORE YOU PAY",
      slides: g.steps.map(([title, text]) => ({ kind: "point", title, text })),
      cta: { l1: "Save this before", l2: "you buy land", sub: "Step-by-step guide with official sources.", url: "sendfair.africa", share: "Share with someone buying land back home" },
      body: `Buying land in ${g.name} from abroad? Do these ${g.steps.length} checks before you pay a shilling: ${g.steps.map(([t]) => t.toLowerCase()).join("; ")}. Not legal advice: use your own lawyer.`,
      path: `guides/buying-land/${cid}/`, question: "Have you bought land back home while living abroad? What would you check first? 👇",
      foot: `General guidance, not legal advice · sendfair.africa`, building: true
    };
  }
  if (topic === "fly-home") {
    const cid = dayCountry(date);
    const r = corridors.receivers.find((x) => x.id === cid);
    if (!r) return null;
    return {
      cid, hook: `Flying home to ${r.name}? 5 things to sort before you go`, pill: "TRIP CHECKLIST",
      slides: [
        { kind: "point", title: "Search flights with your dates", text: "Pick your dates on SendFair's Book a flight page. Any city works, and the search opens with real fares for those days. Compare more than one airline before you book." },
        { kind: "point", title: "Get an eSIM before you land", text: "An eSIM gives you data the moment you land, without hunting for a SIM card at the airport. Buy it before you fly and install it at home." },
        { kind: "point", title: "Book your airport pickup", text: "A pre-booked transfer meets you at arrivals at a price agreed in advance, so there's no haggling after a long flight." },
        { kind: "point", title: "Flight delayed or cancelled?", text: "On flights covered by UK or EU passenger rules, a long delay or a cancellation can mean compensation. Claim services can check it for you." },
        { kind: "point", title: "Send money before you travel", text: "Compare transfer services before you go, so family has cash ready when you arrive and you don't change money at the airport." }
      ],
      cta: { l1: "Save this for", l2: "the trip home", sub: "Flights, eSIM and pickup in one place.", url: `sendfair.africa/flying-home`, share: "Share with someone flying home soon" },
      body: `Flying home to ${r.name}? Sort these 5 before you go: search flights with your dates, get an eSIM, book the airport pickup, know your rights if the flight is delayed, and send money ahead.`,
      path: `flying-home/${cid}/`, question: "When are you next flying home? 👇", foot: "Trip checklist · sendfair.africa", building: false
    };
  }
  if (topic === "christmas") {
    const b = bestToday("uk", "kenya") || bestToday("uk", "nigeria");
    const slides = [
      { kind: "point", title: "Send early", text: "Transfers can take longer around the holidays, when banks close. Send a few days before the date the money is needed." },
      { kind: "point", title: "Compare on the day", text: "The service that pays the most changes often. Check before every transfer, not just once a year." },
      ...(b ? [{ kind: "row", label: `Best today: ${b.top.p.name}`, value: money(b.top.gets, b.r.currency), final: b.top.gets }] : []),
      { kind: "point", title: "Mobile money for speed", text: "Mobile money often arrives in minutes; a bank deposit can take a day or more over the holidays." },
      { kind: "point", title: "Need a flight too?", text: "Search any city on SendFair's Book a flight page, then sort the eSIM and airport pickup." }
    ];
    return {
      cid: b ? b.r.id : "kenya", hook: "Sending money home for Christmas? 4 tips", pill: "CHRISTMAS", lastNote: b ? `for ${sendMoney(b.amount, b.s.currency)} to ${b.r.name}, after fees and margin` : "",
      slides,
      cta: { l1: "Save this for", l2: "Christmas", sub: "Today's best service for every route.", url: "sendfair.africa", share: "Share with someone sending money home" },
      body: `Sending money home for Christmas? Send early, compare on the day${b ? ` (today ${b.top.p.name} pays the most on ${sendMoney(b.amount, b.s.currency)} to ${b.r.name}: ${money(b.top.gets, b.r.currency)})` : ""}, use mobile money for speed, and plan the trip home in one place.`,
      path: "send-money-home-for-christmas/", question: "Who are you sending to this Christmas? 👇", foot: `Checked ${date} · sendfair.africa`, building: false
    };
  }
  if (topic === "stage-payments") {
    const cid = dayCountry(date);
    const c = (buildCosts.countries || {})[cid];
    const est = c && BC.estimate(buildCosts, cid, 110, 1, midmarket.rates || {});
    if (!est || !(est.total > 0)) return null;
    const total = Math.round(est.total / 1000) * 1000;
    const rows = STAGES.map(([name, pctv]) => ({ kind: "row", label: `${name} (${pctv}%)`, value: money(total * pctv / 100, est.currency), final: total * pctv / 100 }));
    return {
      cid, hook: `Building in ${c.name} from abroad? Pay in 5 stages`, pill: "PAYMENT PLAN",
      slides: [{ kind: "row", label: "3-bedroom budget (guide)", value: money(total, est.currency), final: total }, ...rows],
      lastNote: "guide amount, not a quote",
      insight: "Pay each stage only after you've seen the work: dated photos, a video call or someone you trust on site.",
      cta: { l1: "Plan your", l2: "stage payments", sub: "Change the split and your budget, free.", url: "sendfair.africa/cost-to-build", share: "Share with someone building back home" },
      body: `Building a 3-bedroom house in ${c.name} from abroad? On SendFair's guide budget of ${money(total, est.currency)} (no land or contractor fee), a common 5-stage split is: ${STAGES.map(([n, p]) => `${n.toLowerCase()} ${p}%`).join(", ")}. Your contract's schedule comes first.`,
      path: "cost-to-build/stage-payments/", question: "How do you check the work before paying your builder? 👇", foot: `Guide budget, updated ${buildCosts.updated} · sendfair.africa`, building: true
    };
  }
  if (topic === "school-fees") {
    const order = ["kenya", "uganda", "nigeria", "ghana"];
    const dc = dayCountry(date);
    const cid = FEES[dc] ? dc : order[wk % order.length];
    const r = corridors.receivers.find((x) => x.id === cid);
    const fee = (FEES[cid] || [])[1];
    if (!r || !fee) return null;
    const rows = [{ kind: "row", label: "Fee to cover", value: money(fee, r.currency), final: fee }];
    for (const sid of ["uk", "us", "canada", "europe"]) {
      const b = bestToday(sid, cid);
      if (!b || !(b.top.ev && b.top.ev.rate > 0)) continue;
      const need = Math.ceil(fee / b.top.ev.rate + (b.top.ev.fee || 0));
      rows.push({ kind: "row", label: `From ${b.s.short}: ${b.top.p.name}`, value: sendMoney(need, b.s.currency), final: need });
    }
    if (rows.length < 3) return null;
    return {
      cid, hook: `Paying ${money(fee, r.currency)} school fees in ${r.name}? Send this today`, pill: "SCHOOL FEES",
      slides: [...rows, { kind: "point", title: "Pay the school directly", text: "Pay into the school's own bank or mobile money account, with the student's name and admission number as the reference. Keep the receipt." }],
      lastNote: "to send, fee included, best service today",
      cta: { l1: "Check your", l2: "own fee amount", sub: "Every amount, from every country.", url: `sendfair.africa/school-fees`, share: "Share with a parent paying fees from abroad" },
      body: `Paying ${money(fee, r.currency)} school fees in ${r.name} this January? With today's best service you'd send ${rows.slice(1).map((x) => `${x.value} from ${x.label.replace(/^From /, "").replace(/:.*/, "")}`).join(", ")}, fee included. Pay the school directly with the admission number as the reference.`,
      path: `school-fees/${cid}/`, question: "Which school fees are you paying this term? 👇", foot: `Checked ${date} · sendfair.africa`, building: false
    };
  }
  if (topic === "checklist") {
    const n = CHECKLIST.reduce((a, [, i]) => a + i.length, 0);
    return {
      cid: dayCountry(date), hook: `Building back home from abroad? ${n} checks, free`, pill: "FREE DOWNLOAD",
      slides: CHECKLIST.map(([h, items]) => ({ kind: "point", title: h, text: items.slice(0, 3).join(". ") + "." })),
      cta: { l1: "Get the full", l2: "free checklist", sub: "Printable, from land to handover.", url: "sendfair.africa/downloads", share: "Share with someone building back home" },
      body: `Building a house back home from abroad? Our free checklist has ${n} checks in 5 stages, from buying land to the handover, so you never pay for work you haven't seen.`,
      path: "downloads/building-from-abroad-checklist/", question: "Which stage of building from abroad worries you most? 👇", foot: "Free checklist · sendfair.africa", building: true
    };
  }
  return null;
}

export function buildCarouselPlan(now = new Date()) {
  const date = postDate(now);
  const topic = topicFor(date);
  if (!topic) return null;
  const t = buildTopic(topic, date);
  if (!t) return null;
  const series = TOPIC_SERIES[topic];
  const url = `${site}/${t.path}`;
  const tagsC = hashtagsFor(t.building ? "house" : t.cid);
  const head = `${series.emoji} ${series.name} | ${t.body}`;
  const swipe = `Swipe 👉 Save this 📌`;
  const share = t.building ? "Share this with someone building back home 🔁" : "Share this with someone who sends money home 🔁";
  const captions = {
    instagram: [head, swipe, `Full guide: ${url}?ref=ig (tap the link in bio 🔗)`, t.question, `${share}\n${FOLLOW}`, tagsC].join("\n\n"),
    // Facebook (22 Dec 2026): the link only in the first comment when schedule.fbLinkInComment is true,
    // and no share/follow ask when schedule.fbShareFollowLines is false (both cut Facebook reach).
    facebook: [head, swipe, schedule.fbLinkInComment === true ? "Full guide: link in the first comment 👇" : `Full guide 👉 ${url}?ref=fb`, t.question, schedule.fbShareFollowLines === false ? "" : `${share}\n${FOLLOW}`, tagsC].filter(Boolean).join("\n\n")
  };
  return { date, topic, template: `carousel-${topic}`, route: `${t.cid}-${topic}`, series, ...t, url, captions, comment: t.question, comments: { facebook: `Full guide 👉 ${url}?ref=fb\n\n${t.question}`.trim(), instagram: `Full guide 👉 ${url}?ref=ig\n\n${t.question}`.trim() } };
}

// ---------- render ----------
async function render(plan) {
  const D = await import("./reel-design.mjs");
  const { Resvg, initWasm } = await import("@resvg/resvg-wasm");
  await initWasm(fs.readFileSync("node_modules/@resvg/resvg-wasm/index_bg.wasm"));
  const fonts = ["src/fonts/figtree-latin-400-normal.ttf", "src/fonts/figtree-latin-700-normal.ttf"].map((f) => new Uint8Array(fs.readFileSync(f)));
  const png = (svg) => new Resvg(svg.replaceAll('font-family="Arial, Helvetica, sans-serif"', 'font-family="Figtree"'), { fitTo: { mode: "width", value: 1080 }, font: { fontBuffers: fonts, defaultFontFamily: "Figtree" } }).render().asPng();
  // Photos: the country's own set (data/social/photo-cache), a different pair from the Reel's.
  let list = {};
  try { list = read("data/social/photos.json"); } catch {}
  const ids = ((list.countries || {})[plan.cid] || []).map((p) => p.id).filter((id) => fs.existsSync(`data/social/photo-cache/${id}.jpg`));
  const at = (n) => ids.length ? D.asset(`data/social/photo-cache/${ids[n % ids.length]}.jpg`, "image/jpeg") : null;
  const wk = weekNo(plan.date);
  const r = corridors.receivers.find((x) => x.id === plan.cid);
  const ctx = { cid: plan.cid, country: r ? r.name : "", pal: D.palette(plan.cid), photoA: at(wk * 2 + 1), photoB: at(wk * 2 + 2), date: plan.date, providers, building: plan.building, pill: plan.pill, cta: plan.cta, footText: plan.foot };
  const rows = plan.slides.filter((s) => s.kind === "row");
  const points = plan.slides.filter((s) => s.kind === "point");
  const total = plan.slides.length + 2 + (plan.insight ? 1 : 0);
  // The look (owner, 10 Dec 2026): the same new look as the day's Reel (captions, meme, news,
  // scrapbook), so the carousel and the Reel match. CAROUSEL_LOOK=<name> forces one; "classic" is
  // the old card design, kept only as a fallback.
  const { CAROUSEL_LOOKS } = await import("./carousel-themes.mjs");
  const { pickTheme } = await import("./reel-themes.mjs");
  const names = Object.keys(CAROUSEL_LOOKS);
  let look = process.env.CAROUSEL_LOOK || pickTheme(plan.date, schedule.reelThemes);
  if (look !== "classic" && !CAROUSEL_LOOKS[look]) look = names[Math.floor(Date.parse(plan.date + "T00:00:00Z") / 86400000) % names.length];
  const rowList = rows.map((x) => ({ label: x.label, value: x.value }));
  const svgs = [];
  if (look === "classic") {
    svgs.push(D.carouselCover(ctx, plan.hook, plan.series.name, total));
    plan.slides.forEach((s, i) => {
      const n = i + 2;
      if (s.kind === "row") svgs.push(D.carouselRow({ ...ctx, lastNote: plan.lastNote || "" }, plan.hook, rowList, rows.indexOf(s), n, total));
      else svgs.push(D.carouselPoint(ctx, s.title, s.text, points.indexOf(s), points.length, n, total));
    });
    if (plan.insight) svgs.push(D.carouselInsight(ctx, plan.insight, total - 1, total));
    svgs.push(D.carouselCta(ctx, total, total));
  } else {
    const L = CAROUSEL_LOOKS[look];
    const lctx = { ...ctx, seed: plan.date, topic: plan.topic, series: plan.series.name, lastNote: plan.lastNote || "", template: plan.template,
      ticker: plan.slides.map((s) => (s.kind === "row" ? `${s.label}: ${s.value}` : s.title).toUpperCase()).join("  ·  ") };
    svgs.push(L.cover(lctx, plan.hook, total));
    plan.slides.forEach((s, i) => {
      const n = i + 2;
      if (s.kind === "row") svgs.push(L.row(lctx, rowList, rows.indexOf(s), n, total));
      else svgs.push(L.point(lctx, s, points.indexOf(s), points.length, n, total));
    });
    if (plan.insight) svgs.push(L.insight(lctx, plan.insight, total - 1, total));
    svgs.push(L.cta(lctx, total, total));
  }
  console.log(`Look: ${look}`);
  const out = `data/social/carousels/${plan.date}`;
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (/^slide-\d+\.(jpg|png)$/.test(f)) fs.unlinkSync(path.join(out, f));
  const files = [];
  const ff = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
  for (let i = 0; i < svgs.length; i++) {
    const p = path.join(out, `slide-${i + 1}.png`);
    fs.writeFileSync(p, png(svgs[i]));
    if (ff) { execFileSync("ffmpeg", ["-nostdin", "-y", "-v", "error", "-i", p, "-pix_fmt", "yuvj444p", "-q:v", "2", path.join(out, `slide-${i + 1}.jpg`)]); files.push(`slide-${i + 1}.jpg`); }
    else files.push(`slide-${i + 1}.png`);
  }
  const manifest = { ...plan, look, slidesFiles: files };
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  for (const k of ["instagram", "facebook"]) fs.writeFileSync(path.join(out, `caption-${k}.txt`), plan.captions[k] + "\n");
  console.log(`Carousel ${plan.date}: ${plan.topic} (${plan.route}), ${files.length} slides`);
  return manifest;
}

// ---------- publish ----------
async function publish() {
  const date = postDate(new Date(clockNow()));
  const dir = `data/social/carousels/${date}`;
  const m = read(`${dir}/manifest.json`);
  const logPath = "data/social/log.json";
  let log = { attempts: [] };
  try { log = read(logPath); } catch {}
  const DRY = process.env.DRY_RUN === "1";
  const version = process.env.FB_GRAPH_VERSION || "v22.0";
  const pageId = process.env.FB_PAGE_ID, token = process.env.FB_PAGE_TOKEN;
  const base = process.env.R2_PUBLIC_BASE || "";
  const urls = m.slidesFiles.map((f) => `${base}/social/${m.date}/carousel/${f}`);
  const idem = (k) => createHash("sha256").update(`${k}|${m.route}|${m.date}|${m.template}`).digest("hex").slice(0, 16);
  // "queued"/"scheduled": handed over for 19:30 Nairobi (scripts/social-slot.mjs), so done for this run.
  const posted = (k) => (log.attempts || []).some((a) => a.idem === k && ["posted", "queued", "scheduled"].includes(a.status));
  const record = (a) => { log.attempts.push({ at: new Date().toISOString(), date: m.date, template: m.template, route: m.route, ...a }); fs.writeFileSync(logPath, JSON.stringify(log, null, 1) + "\n"); console.log(`[${a.platform}] ${a.type}: ${a.status}${a.error ? " — " + a.error : ""}`); };
  const kIg = idem("instagram-carousel"), kFb = idem("facebook-carousel");
  if (DRY) { record({ platform: "instagram", type: "carousel", status: "dry-run", idem: kIg, slides: urls.length }); record({ platform: "facebook", type: "carousel", status: "dry-run", idem: kFb, slides: urls.length }); return; }
  if (!token || !pageId || !base) throw new Error("FB_PAGE_ID, FB_PAGE_TOKEN and R2_PUBLIC_BASE are needed");
  const g = async (p, body) => { const r = await fetch(`https://graph.facebook.com/${version}/${p}`, body ? { method: "POST", body: new URLSearchParams(body) } : undefined); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(JSON.stringify(j.error || j).slice(0, 300)); return j; };
  let pt = token;
  try { const acc = await g(`me/accounts?access_token=${token}`); const pg = (acc.data || []).find((x) => String(x.id) === String(pageId)); if (pg && pg.access_token) pt = pg.access_token; } catch (e) { console.log("page token lookup:", e.message); }
  let igId = process.env.IG_USER_ID || null;
  try { const d = await g(`${pageId}?fields=instagram_business_account&access_token=${pt}`); igId = (d.instagram_business_account && d.instagram_business_account.id) || igId; } catch {}
  const cm = m.comments || { facebook: `Full guide 👉 ${m.url}?ref=fb\n\n${m.comment || ""}`.trim(), instagram: `Full guide 👉 ${m.url}?ref=ig\n\n${m.comment || ""}`.trim() };
  // Owner (23 Dec 2026): every post goes out at 19:30 Nairobi. Bring in what the site published on
  // earlier days first.
  try { const n = await syncFromWorker(log, record, { pageId, token: pt, only: (a) => String(a.template || "").startsWith("carousel-") }); if (n) console.log(`Synced ${n} posts the site published at 19:30.`); } catch (e) { console.log("sync:", e.message); }
  const slot = slotTime(m.date);
  const sched = { scheduledFor: new Date(slot).toISOString() };
  const wait = async (id) => { for (let i = 0; i < 36; i++) { const st = await g(`${id}?fields=status_code&access_token=${pt}`); if (st.status_code === "FINISHED") return; if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(JSON.stringify(st)); await new Promise((r) => setTimeout(r, 5000)); } throw new Error("not finished " + id); };
  if (posted(kIg)) console.log("[instagram] carousel already posted today; skipping.");
  else if (igId) {
    try {
      const children = [];
      for (const u of urls.slice(0, 10)) children.push((await g(`${igId}/media`, { image_url: u, is_carousel_item: "true", access_token: pt })).id);
      for (const c of children) await wait(c);
      const parent = await g(`${igId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: m.captions.instagram, access_token: pt });
      await wait(parent.id);
      // Instagram has no scheduling: the Worker publishes the ready container at 19:30:00 Nairobi.
      let md = mode(m.date, QUEUE_LEAD_MS);
      let queued = false;
      if (md === "schedule") {
        const q = await queueToWorker({ date: m.date, pageId, token: pt, items: [{ key: "instagram-carousel", platform: "instagram", action: "publish", igUserId: igId, creationId: parent.id, comment: cm.instagram || "" }] });
        if (q.ok) { queued = true; record({ platform: "instagram", type: "carousel", status: "queued", idem: kIg, slotKey: "instagram-carousel", containerId: parent.id, slides: children.length, link: `${m.url}?ref=ig`, ...sched }); console.log(`[instagram] carousel ready; the site publishes it at ${nairobiClock(slot)} Nairobi.`); }
        else if (slot - clockNow() > MAX_WAIT_MS) throw new Error(`${q.error}; too early to wait in this run, the next run tries again`);
        else md = "wait";
      }
      if (!queued) {
        if (md === "wait") { console.log(`[instagram] waiting until ${nairobiClock(slot)} Nairobi`); await sleepUntil(slot); }
        const pub = await g(`${igId}/media_publish`, { creation_id: parent.id, access_token: pt });
        record({ platform: "instagram", type: "carousel", status: "posted", postId: pub.id, idem: kIg, slides: children.length });
      }
    } catch (e) { record({ platform: "instagram", type: "carousel", status: "failed", idem: kIg, error: String(e.message || e).slice(0, 300) }); }
  } else record({ platform: "instagram", type: "carousel", status: "skipped", idem: kIg, error: "no Instagram Business account" });
  // Facebook: a multi-photo post (each slide uploaded unpublished, then one feed post that attaches them).
  // schedule.fbCarousel false (22 Dec 2026, owner chose fewer Facebook posts): Facebook gets only the
  // daily Reel, Reels being its best format; the carousel still goes to Instagram.
  if (schedule.fbCarousel === false) console.log("[facebook] carousels are off for Facebook (schedule.fbCarousel); Instagram only.");
  else if (posted(kFb)) console.log("[facebook] carousel already posted today; skipping.");
  else {
    try {
      const media = [];
      for (const u of urls.slice(0, 10)) media.push((await g(`${pageId}/photos`, { url: u, published: "false", access_token: pt })).id);
      const body = { message: m.captions.facebook, access_token: pt };
      media.forEach((id, i) => { body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
      // Facebook's own scheduler publishes it at 19:30 Nairobi (needs 10+ minutes' notice).
      const md = mode(m.date, FB_LEAD_MS);
      if (md === "wait") await sleepUntil(slot);
      if (md === "schedule") Object.assign(body, { published: "false", scheduled_publish_time: String(Math.floor(slot / 1000)) });
      const post = await g(`${pageId}/feed`, body);
      if (md === "schedule") {
        record({ platform: "facebook", type: "carousel", status: "scheduled", postId: post.id, idem: kFb, slotKey: "facebook-carousel", slides: media.length, link: `${m.url}?ref=fb`, ...sched });
        const q = await queueToWorker({ date: m.date, pageId, token: pt, items: [{ key: "facebook-carousel", platform: "facebook", action: "comment", objectId: post.id, comment: cm.facebook || "" }] });
        if (!q.ok) console.log(`[facebook] ${q.error}; the first comment can't be added automatically.`);
      } else record({ platform: "facebook", type: "carousel", status: "posted", postId: post.id, idem: kFb, slides: media.length });
    } catch (e) { record({ platform: "facebook", type: "carousel", status: "failed", idem: kFb, error: String(e.message || e).slice(0, 300) }); }
  }
  // First comment with the link under each carousel (owner's rule, 12 Dec 2026: every post and
  // comment carries the link). Keyed per post, so a rerun only adds a missing comment.
  for (const a of (log.attempts || []).filter((x) => x.date === m.date && x.template === m.template && x.type === "carousel" && x.status === "posted" && x.postId)) {
    const k = createHash("sha256").update(`comment|${a.platform}|${a.idem}|${a.postId}`).digest("hex").slice(0, 16);
    if (posted(k) || !cm[a.platform]) continue;
    try {
      const c = await g(`${a.postId}/comments`, { message: cm[a.platform], access_token: pt });
      record({ platform: a.platform, type: "comment", status: "posted", postId: c.id, on: a.postId, onType: "carousel", idem: k, link: `${m.url}?ref=${a.platform === "facebook" ? "fb" : "ig"}` });
    } catch (e) { record({ platform: a.platform, type: "comment", status: "failed", on: a.postId, onType: "carousel", idem: k, error: String(e.message || e).slice(0, 300) }); }
  }
}

const isCli = process.argv[1] && path.basename(process.argv[1]) === "social-carousel.mjs";
if (isCli) {
  if (process.argv.includes("--publish")) await publish();
  else {
    const plan = buildCarouselPlan();
    if (!plan) { console.log("No carousel today."); fs.writeFileSync("data/social/carousel-date.txt", ""); }
    else { await render(plan); fs.writeFileSync("data/social/carousel-date.txt", plan.date); }
  }
}
