// Embeddable house-cost widget: GET /embed/house/?c=kenya&b=3&theme=light
// For diaspora blogs, associations, churches, architects and property sites. Lightweight HTML (system fonts,
// no third-party scripts, cookies or trackers) that any site may frame. The figures come from
// data/house-cards.json, written by the same build as the calculator pages, so they match the size table there.
// Visitors can switch country and size inside the widget; "See every line" opens the calculator.
// Cached at the edge per country + size + theme + build; loads are counted per embedding host like the rate
// widget (KV embed:<day>:<host>#house, see countLoad in embed-worker.js).
import { countLoad } from "./embed-worker.js";

const CACHE_SECONDS = 900;
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SYM = { GBP: "£", USD: "$" };

let CARDS = { at: 0, value: null };
async function cardsFor(env, origin) {
  if (CARDS.value && Date.now() - CARDS.at < 60000) return CARDS.value;
  const r = await env.ASSETS.fetch(new Request(origin + "/data/house-cards.json"));
  const value = r.ok ? await r.json() : null;
  CARDS = { at: Date.now(), value };
  return value;
}

function headers(extra) {
  return Object.assign({
    "Content-Type": "text/html; charset=utf-8",
    // Like /embed/widget/, a page other sites may frame.
    "Content-Security-Policy": "frame-ancestors *; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff"
  }, extra || {});
}

function dateLabel(iso) {
  const d = new Date(String(iso || "") + "T00:00:00Z");
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// Compact data for the widget's own script: country -> [name, currency, converted, {size: [total, m2, gbp, usd]}].
function compact(cards) {
  const out = {};
  for (const [id, c] of Object.entries(cards.countries || {})) {
    const sizes = {};
    for (const [b, x] of Object.entries(c.sizes || {})) sizes[b] = [x.total, x.m2, x.gbp || 0, x.usd || 0];
    out[id] = [c.name, c.currency, c.converted ? 1 : 0, sizes];
  }
  return out;
}

export function houseWidgetHtml({ cards, c, b, dark, origin }) {
  const data = compact(cards);
  // Countries with mostly local prices first, then the rest, each in name order.
  const ids = Object.keys(data).sort((x, y) => (data[x][2] - data[y][2]) || data[x][0].localeCompare(data[y][0]));
  const country = data[c];
  const x = country[3][b];
  const fmt = (n, cur) => cur + " " + Math.round(n).toLocaleString("en");
  const abroad = (cur, gbp, usd) => [["GBP", gbp], ["USD", usd]].filter(([k, v]) => k !== cur && v > 0).map(([k, v]) => SYM[k] + Math.round(v).toLocaleString("en")).join(" · ");
  const more = `${origin}/cost-to-build/${c}/${b !== "3" ? `?size=${b}&` : "?"}ref=embed`;
  const opts = ids.map((id) => `<option value="${esc(id)}"${id === c ? " selected" : ""}>${esc(data[id][0])}</option>`).join("");
  const sizes = ["1", "2", "3", "4", "5"].map((n) => `<button type="button" data-b="${n}"${n === b ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${n} bed</button>`).join("");
  const ab = abroad(country[1], x[2], x[3]);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Cost to build a house in ${esc(country[0])} · SendFair</title>
<style>
:root{--bg:${dark ? "#111853" : "#ffffff"};--ink:${dark ? "#ffffff" : "#151b45"};--muted:${dark ? "#c7cdf1" : "#5c6287"};--line:${dark ? "rgba(199,205,241,.25)" : "#e4e6f0"};--accent:${dark ? "#f6b52b" : "#1b2470"};--chip:${dark ? "rgba(246,181,43,.14)" : "#f0f1f8"}}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.w{padding:14px 14px 10px;border:1px solid var(--line);border-radius:12px;min-height:100vh}
h1{font-size:15px;margin:0 0 8px}
select{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:5px 8px;max-width:100%}
.s{display:flex;gap:4px;flex-wrap:wrap;margin:10px 0 12px}
.s button{font-weight:600;font-size:12px;line-height:1;font-family:inherit;color:var(--accent);background:var(--chip);border:1px solid transparent;border-radius:999px;padding:7px 9px;cursor:pointer}
.s button[aria-pressed="true"]{background:var(--accent);color:${dark ? "#111853" : "#fff"}}
.k{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin:0}
.h{color:var(--muted);font-size:12px;font-weight:600;margin:0}
.t{font-size:26px;font-weight:800;color:var(--accent);font-variant-numeric:tabular-nums;margin:2px 0 0;letter-spacing:-.5px}
.a{color:var(--muted);margin:2px 0 0;font-size:13px}
.n{color:var(--muted);font-size:11px;margin:10px 0 0}
.f{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:var(--muted)}
a.c{display:inline-block;background:var(--accent);color:${dark ? "#111853" : "#fff"};text-decoration:none;font-weight:700;border-radius:999px;padding:7px 12px;font-size:12px;white-space:nowrap}
@media (max-width:300px){.w{padding:10px 10px 8px}h1{font-size:14px;margin-bottom:6px}.s{gap:3px;margin:8px 0 10px}.s button{font-size:11px;padding:6px 7px}.t{font-size:22px}.n{margin-top:8px}.f{margin-top:8px;flex-wrap:wrap}}
</style>
</head>
<body>
<div class="w">
<h1>What will a house cost back home?</h1>
<label class="k" for="cty">Country</label><br>
<select id="cty">${opts}</select>
<div class="s" role="group" aria-label="House size">${sizes}</div>
<p class="h" id="lbl">${esc(b)}-bedroom bungalow, ${esc(x[1])} m²</p>
<p class="t" id="tot">${esc(fmt(x[0], country[1]))}</p>
<p class="a" id="ab">${ab ? "About " + esc(ab) : ""}</p>
<p class="n" id="note">Materials, labour and the permit${country[2] ? ", with some guide prices" : ""}. Land and the contractor's fee are not included. Prices checked ${esc(dateLabel(cards.pricesUpdated))}.</p>
<div class="f"><span>SendFair</span><a class="c" id="more" href="${esc(more)}" target="_blank" rel="noopener">See every line</a></div>
</div>
<script>(function(){
var D=${JSON.stringify(data).replace(/</g, "\\u003c")},O=${JSON.stringify(origin)},S={GBP:"£",USD:"$"},c=${JSON.stringify(c)},b=${JSON.stringify(b)},host="";
try{host=new URL(document.referrer).hostname.replace(/^www\\./,"")}catch(e){}
function $(i){return document.getElementById(i)}
function fmt(n,cur){return cur+" "+Math.round(n).toLocaleString("en")}
function draw(){var k=D[c],x=k[3][b];if(!x){b="3";x=k[3][b]}
var ab=[["GBP",x[2]],["USD",x[3]]].filter(function(p){return p[0]!==k[1]&&p[1]>0}).map(function(p){return S[p[0]]+Math.round(p[1]).toLocaleString("en")}).join(" · ");
$("lbl").textContent=b+"-bedroom bungalow, "+x[1]+" m²";$("tot").textContent=fmt(x[0],k[1]);$("ab").textContent=ab?"About "+ab:"";
$("note").textContent=$("note").textContent.replace(/permit(, with some guide prices)?\\./,"permit"+(k[2]?", with some guide prices":"")+".");
var btn=document.querySelectorAll(".s button");for(var i=0;i<btn.length;i++)btn[i].setAttribute("aria-pressed",btn[i].getAttribute("data-b")===b?"true":"false");
$("more").href=O+"/cost-to-build/"+c+"/"+(b!=="3"?"?size="+b+"&":"?")+"ref=embed"+(host?"&host="+encodeURIComponent(host):"")}
$("cty").addEventListener("change",function(){c=this.value;draw()});
document.querySelector(".s").addEventListener("click",function(e){var t=e.target.closest("button");if(!t)return;b=t.getAttribute("data-b");draw()});
if(host)draw();
})();</script>
</body>
</html>`;
}

export async function embedHouse(request, env, ctx) {
  try {
    countLoad(env, ctx, request, "house");
    const u = new URL(request.url);
    const theme = u.searchParams.get("theme") === "dark" ? "dark" : "light";
    let c = String(u.searchParams.get("c") || "kenya").toLowerCase();
    let b = String(u.searchParams.get("b") || "3");
    if (!/^[a-z]{2,20}$/.test(c) || !/^[1-5]$/.test(b)) return new Response("Unknown country or size.", { status: 400, headers: headers({ "Cache-Control": "no-store" }) });
    const cards = await cardsFor(env, u.origin);
    if (!cards) return new Response("House prices are unavailable right now.", { status: 503, headers: headers({ "Cache-Control": "no-store" }) });
    if (!cards.countries[c]) return new Response("Unknown country.", { status: 404, headers: headers({ "Cache-Control": "no-store" }) });
    if (!cards.countries[c].sizes[b]) b = "3";
    const cacheKey = new Request(`${u.origin}/embed/house/?c=${c}&b=${b}&theme=${theme}&v=${encodeURIComponent(cards.generatedAt || "0")}`);
    const hit = await caches.default.match(cacheKey);
    if (hit) return hit;
    const html = houseWidgetHtml({ cards, c, b, dark: theme === "dark", origin: u.origin });
    const res = new Response(html, { headers: headers({ "Cache-Control": `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}` }) });
    ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
    return res;
  } catch (e) {
    console.error("house widget failed", e && e.stack ? e.stack : String(e));
    return new Response("House prices are unavailable right now.", { status: 500, headers: headers({ "Cache-Control": "no-store" }) });
  }
}
