// Read-only: lists the Facebook Page's videos/Reels and posts, and Instagram media, published on one
// date (UTC), so duplicates can be spotted without opening the apps. Changes nothing.
//   DATE=2026-11-21 node scripts/social-inspect.mjs
const v = process.env.FB_GRAPH_VERSION || "v22.0", pageId = process.env.FB_PAGE_ID, token = process.env.FB_PAGE_TOKEN;
const date = process.env.DATE;
if (!pageId || !token || !date) throw new Error("FB_PAGE_ID, FB_PAGE_TOKEN and DATE are needed");
const g = async (p) => { const r = await fetch(`https://graph.facebook.com/${v}/${p}`); const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j; };
let pt = token;
try { const acc = await g(`me/accounts?access_token=${token}`); const pg = (acc.data || []).find((x) => String(x.id) === String(pageId)); if (pg) pt = pg.access_token; } catch (e) { console.log("page token:", e.message); }
const since = Math.floor(Date.parse(date + "T00:00:00Z") / 1000) - 3 * 3600, until = since + 86400 + 3 * 3600;
const show = (label, items) => { console.log(`\n${label}: ${items.length}`); for (const x of items) console.log(`  ${x.created_time || x.timestamp}  id ${x.id}  ${String(x.description || x.message || x.caption || x.title || "").replace(/\s+/g, " ").slice(0, 90)}`); };
try { const vids = await g(`${pageId}/videos?fields=id,created_time,description,title&since=${since}&until=${until}&limit=50&access_token=${pt}`); show("Facebook videos/Reels", vids.data || []); } catch (e) { console.log("videos:", e.message); }
try { const posts = await g(`${pageId}/posts?fields=id,created_time,message&since=${since}&until=${until}&limit=50&access_token=${pt}`); show("Facebook posts", posts.data || []); } catch (e) { console.log("posts:", e.message); }
try {
  const d = await g(`${pageId}?fields=instagram_business_account&access_token=${pt}`);
  const ig = d.instagram_business_account && d.instagram_business_account.id;
  if (ig) { const m = await g(`${ig}/media?fields=id,timestamp,caption,media_type,permalink&limit=40&access_token=${pt}`); show("Instagram media that day", (m.data || []).filter((x) => { const t = Date.parse(x.timestamp) / 1000; return t >= since && t < until; })); }
} catch (e) { console.log("instagram:", e.message); }
