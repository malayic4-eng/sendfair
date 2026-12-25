// Data pages added 25 Dec 2026 (owner's list of seven content additions):
//   /cost-to-build/materials-index/            Building Materials Price Index (monthly issues, CSV)
//   /cost-to-build/labour-costs/               Construction labour day rates in every country
//   /cost-to-build/check-your-quote/           Free line-by-line quote checker (runs in the browser)
//   /send-money/delivery-times/                Delivery times reported by senders (user-reported only)
// Every figure comes from data/*.json, which carries its own source, unit and date. Nothing here is
// invented: where a country has no price of its own, the page says so.
import fs from "node:fs";
import path from "node:path";
import { MATERIALS, changes, issueCsv, monthLabel, nextMonth } from "./materials-index-lib.mjs";

export function loadMaterialsIndex(root) {
  const f = path.join(root, "data/materials-index.json");
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : { issues: [] };
}

const TRADES = [
  { key: "mason", name: "Mason", alt: "fundi wa mawe, bricklayer" },
  { key: "hand", name: "Labourer", alt: "casual helper, mkono" },
  { key: "carpenter", name: "Carpenter", alt: "" },
  { key: "plumber", name: "Plumber", alt: "" },
  { key: "spark", name: "Electrician", alt: "" },
  { key: "painter", name: "Painter", alt: "" }
];

export function writeDataPages(c, MI) {
  const { page, write, link, esc, plain, R, BC, buildCosts, midmarket, config, site, urls, crumbs, crumbNav, faqLd, faqBlock, NOW, corridors, providers, BUILD_DATE } = c;
  const rates = midmarket.rates || {};
  const money = (n, cur, d) => esc(plain(R.money(n, cur, d)));
  const usd = (n, cur, r) => { const rate = r || Number(rates[cur]); return rate > 0 && n > 0 ? money(n / rate, "US$", n / rate >= 100 ? 0 : 2) : "–"; };
  const dateL = (iso) => { const t = new Date(String(iso).slice(0, 10) + "T00:00:00Z"); return isNaN(t) ? String(iso || "") : t.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };
  const pctTxt = (p) => p == null ? "–" : `${p > 0 ? "+" : ""}${(p * 100).toFixed(1)}%`;
  const countryIds = Object.keys(buildCosts.countries).sort((a, b) => buildCosts.countries[a].name.localeCompare(buildCosts.countries[b].name));
  const picker = (id, label, opts, first) => `<p class="mp-pick"><label for="${id}">${esc(label)}</label><select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v === first ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></p>`;
  // One block at a time, picked from a list; every block shows without script.
  const pickScript = (sel, cls) => `<script>(function(){var s=document.getElementById("${sel}");if(!s)return;var all=[].slice.call(document.querySelectorAll(".${cls}"));function show(v){all.forEach(function(x){x.hidden=x.getAttribute("data-id")!==v;});}show(s.value);s.addEventListener("change",function(){show(s.value);});})();</script>`;

  // ---------- Building Materials Price Index ----------
  const issues = (MI.issues || []).slice().sort((a, b) => a.month.localeCompare(b.month));
  const latest = issues[issues.length - 1];
  const MI_REL = "cost-to-build/materials-index/";
  const miCrumb = [[config.siteName, ""], ["Build a house", "cost-to-build/"], ["Materials Price Index", MI_REL]];
  const ranked = (iss) => Object.entries(iss.countries).filter(([, x]) => x.complete && x.basketUsd).sort((a, b) => a[1].basketUsd - b[1].basketUsd);
  const basketWords = (iss) => `${Math.round(iss.basket.cement)} bags of cement, ${Math.round(iss.basket.steel).toLocaleString("en")} kg of steel bar, ${Math.round(iss.basket.blocks).toLocaleString("en")} blocks, ${Math.round(iss.basket.sand)} m³ of sand, ${Math.round(iss.basket.ballast)} m³ of ballast and ${Math.round(iss.basket.roof)} m² of roofing sheet`;
  const summaryOf = (iss) => {
    const r = ranked(iss);
    if (!r.length) return `${iss.label}: prices for ${Object.keys(iss.countries).length} countries.`;
    const lo = r[0], hi = r[r.length - 1];
    return `${iss.label}: the shell materials for a 110 m² bungalow cost from about ${plain(R.money(lo[1].basketUsd, "US$", 0))} in ${lo[1].name} to ${plain(R.money(hi[1].basketUsd, "US$", 0))} in ${hi[1].name}, across the ${r.length} countries with all six prices of their own.`;
  };
  const method = (iss, pre) => `<h2>How the index is built</h2>
<ul>
<li><strong>Six prices.</strong> A 50 kg bag of cement, a kilogram of steel bar, a building block, a cubic metre of sand, a cubic metre of ballast (gravel) and a square metre of roofing sheet. They are the prices the <a href="${link(pre, "cost-to-build/")}">house calculator</a> uses, each with its seller or published list, its unit and the day it was checked.</li>
<li><strong>Own prices only.</strong> A country is priced only from its own sources. A line borrowed or scaled from another country is left out, and a line we could only read as a guide is marked "guide".</li>
<li><strong>The basket.</strong> The six materials in the quantities the calculator uses for a 110 m² one-floor bungalow: ${esc(basketWords(iss))}. It is a fixed basket for comparing countries and months. Each country is priced at its usual type, named in the tables (roofing differs most: box-profile sheet in Kenya, aluminium in Ghana, galvanised sheet in Egypt). It is not a whole house: there is no labour, finishes, plumbing, wiring, land or contractor in it.</li>
<li><strong>US dollars.</strong> Local prices are changed into US dollars at the mid-market rate on the day of the issue${iss.fxAt ? ` (${esc(dateL(iss.fxAt))})` : ""}. A change in the dollar figure can come from the exchange rate alone, so the local change is shown first.</li>
<li><strong>Change since last month.</strong> A price that was not rechecked since the previous issue shows "not rechecked", not 0%. The basket change is given only when all six prices were rechecked.</li>
<li><strong>Monthly.</strong> Prices are rechecked by hand each month. A new issue is published on the 1st for the month before.</li>
</ul>
<p class="note">Free to reuse under CC BY 4.0. Please cite “Source: SendFair Building Materials Price Index (sendfair.africa)”. Shop and seller prices change by town, brand, season and quantity; ask for a written quote.</p>`;

  if (latest) {
    for (let i = 0; i < issues.length; i++) {
      const iss = issues[i], before = issues[i - 1] || null, ch = changes(iss, before);
      const rel = `${MI_REL}${iss.month}/`;
      const r = ranked(iss);
      const partial = Object.entries(iss.countries).filter(([, x]) => !x.complete).sort((a, b) => a[1].name.localeCompare(b[1].name));
      const basketRows = r.map(([id, x]) => `<tr><th scope="row"><a href="${link("../../../", `cost-to-build/${id}/`)}">${esc(x.name)}</a>${x.guideLines.length ? ` <span class="tag-guide">guide</span>` : ""}<span class="sub">${esc(/national/i.test(x.city) ? "National prices" : x.city)}</span></th><td class="num">${money(x.basketLocal, x.currency)}</td><td class="num">${money(x.basketUsd, "US$", 0)}</td><td class="num">${before ? (ch[id] && ch[id].basketPct != null ? pctTxt(ch[id].basketPct) : "not rechecked") : "first issue"}</td></tr>`).join("");
      const matTables = MATERIALS.map((m) => {
        const rows = Object.entries(iss.countries).filter(([, x]) => x.lines[m.key]).sort((a, b) => (a[1].lines[m.key].price / (a[1].usdRate || 1)) - (b[1].lines[m.key].price / (b[1].usdRate || 1))).map(([id, x]) => {
          const l = x.lines[m.key], cl = ch[id] && ch[id].lines[m.key];
          const extra = "";
          return `<tr><th scope="row">${esc(x.name)}${l.guide ? ` <span class="tag-guide">guide</span>` : ""}<span class="sub">${l.type && !/^typical$/i.test(l.type) ? `${esc(l.type)} · ` : ""}Checked ${esc(dateL(l.checked))}${l.url ? ` · <a href="${esc(l.url)}" target="_blank" rel="noopener nofollow">source</a>` : ""}</span></th><td class="num">${money(l.price, x.currency)}${extra}</td><td class="num">${x.usdRate ? money(l.price / x.usdRate, "US$", 2) : "–"}</td>${before ? `<td class="num">${cl ? (cl.rechecked ? pctTxt(cl.pct) : "not rechecked") : "–"}</td>` : ""}</tr>`;
        }).join("");
        return `<section class="mi-mat" data-id="${m.key}"><h3>${esc(m.name)}, per ${esc(m.unit)}</h3><div class="table-wrap"><table class="rates-table mi-table"><thead><tr><th scope="col">Country</th><th scope="col" class="num">Local</th><th scope="col" class="num">US$</th>${before ? `<th scope="col" class="num">Since ${esc(monthLabel(before.month).split(" ")[0])}</th>` : ""}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
      }).join("");
      const lo = r[0], hi = r[r.length - 1];
      const body = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../../", [...miCrumb, [iss.label, rel]])}
<h1>Building Materials Price Index: ${esc(iss.label)}</h1>
<p class="lede">${esc(summaryOf(iss))}${before ? "" : " This is the first issue, so the change from one month to the next starts with the next issue."}</p>
<div class="facts">
  <div><span class="k">Countries with all six prices</span><span class="v num">${r.length} of ${Object.keys(iss.countries).length}</span></div>
  ${lo ? `<div><span class="k">Lowest basket</span><span class="v">${esc(lo[1].name)} · ${money(lo[1].basketUsd, "US$", 0)}</span></div>` : ""}
  ${hi ? `<div><span class="k">Highest basket</span><span class="v">${esc(hi[1].name)} · ${money(hi[1].basketUsd, "US$", 0)}</span></div>` : ""}
  <div><span class="k">Published</span><span class="v">${esc(dateL(iss.published))}</span></div>
</div>
<h2>The basket for a 110 m² bungalow</h2>
<p>${esc(capFirst(basketWords(iss)))}, at each country's own prices. Cheapest first, in US dollars.</p>
<div class="table-wrap"><table class="rates-table mi-table"><thead><tr><th scope="col">Country</th><th scope="col" class="num">Local</th><th scope="col" class="num">US$</th><th scope="col" class="num">Change</th></tr></thead><tbody>${basketRows}</tbody></table></div>
${partial.length ? `<p class="note">Not in the basket because one or more of the six prices is not published there yet: ${esc(partial.map(([, x]) => `${x.name} (no ${MATERIALS.filter((m) => !x.lines[m.key]).map((m) => m.name.toLowerCase()).join(", ")})`).join("; "))}. Their other prices are in the tables below. "Guide" marks a country whose basket includes a price read as a guide rather than a listed price.</p>` : ""}
<h2>Each material, country by country</h2>
${picker("sf-mi-mat", "Material", MATERIALS.map((m) => [m.key, m.name]), "cement")}
${matTables}
${pickScript("sf-mi-mat", "mi-mat")}
${method(iss, "../../../")}
<h2>Download</h2>
<p><a class="btn" href="${link("../../../", `${MI_REL}${iss.month}.csv`)}">Download the prices (CSV)</a></p>
<p><a href="${link("../../../", MI_REL)}">All issues</a> · <a href="${link("../../../", "cost-to-build/labour-costs/")}">Labour costs by country</a> · <a href="${link("../../../", "reports/")}">Remittance Cost Index</a></p>
</article></div></section>`;
      write(rel + "index.html", page({
        prefix: "../../../", canonical: rel, buildPage: false, rank: false, og: "home",
        title: `Building Materials Price Index, ${iss.label} · ${config.siteName}`,
        description: `Cement, steel, blocks, sand, ballast and roofing sheet prices in ${Object.keys(iss.countries).length} African countries for ${iss.label}, in local money and US dollars, with sources. CC BY 4.0.`,
        jsonld: [
          { "@context": "https://schema.org", "@type": "Dataset", name: `SendFair Building Materials Price Index, ${iss.label}`, description: summaryOf(iss), temporalCoverage: iss.month, license: "https://creativecommons.org/licenses/by/4.0/", creator: { "@type": "Organization", name: config.siteName, url: site + "/" }, distribution: [{ "@type": "DataDownload", contentUrl: `${site}/${MI_REL}${iss.month}.csv`, encodingFormat: "text/csv" }] },
          crumbs([...miCrumb, [iss.label, rel]])
        ],
        body
      }));
      write(`${MI_REL}${iss.month}.csv`, issueCsv(iss));
      urls.push(rel);
    }
    const next = nextMonth(latest.month);
    const [ny, nm] = nextMonth(next).split("-");
    const hub = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../", miCrumb)}
<h1>SendFair Building Materials Price Index</h1>
<p class="lede">What the main building materials cost across Africa each month, in local money and in US dollars, from the prices behind our house calculator. Every price has its seller or list and the day it was checked.</p>
<h2>Latest: ${esc(latest.label)}</h2>
<p>${esc(summaryOf(latest))}</p>
<p><a class="btn" href="${link("../../", `${MI_REL}${latest.month}/`)}">Open the ${esc(latest.label)} index</a></p>
<p class="note">The ${esc(monthLabel(next))} issue comes out from 1 ${esc(monthLabel(`${ny}-${nm}`))}.</p>
${issues.length > 1 ? `<h2>All issues</h2><ul class="route-links">${issues.slice().reverse().map((x) => `<li><a href="${link("../../", `${MI_REL}${x.month}/`)}">${esc(x.label)}</a></li>`).join("")}</ul>` : ""}
${method(latest, "../../")}
<p><a href="${link("../../", "cost-to-build/labour-costs/")}">Labour costs by country</a> · <a href="${link("../../", "cost-to-build/material-prices/")}">Material prices inside the house receipt</a> · <a href="${link("../../", "reports/")}">Remittance Cost Index</a></p>
</article></div></section>`;
    write(MI_REL + "index.html", page({
      prefix: "../../", canonical: MI_REL, buildPage: false, rank: false, og: "home",
      title: `Building Materials Price Index for Africa · ${config.siteName}`,
      description: "A monthly index of cement, steel, block, sand, ballast and roofing sheet prices in African countries, in local money and US dollars, with sources and check dates. Free to reuse.",
      jsonld: [crumbs(miCrumb)], body: hub
    }));
    urls.push(MI_REL);
  }

  // ---------- Labour costs by country ----------
  const LB_REL = "cost-to-build/labour-costs/";
  const est = Object.fromEntries(countryIds.map((id) => [id, BC.estimate(buildCosts, id, 110, 1, rates)]).filter(([, e]) => e));
  const tradeRow = (id, key) => {
    const cc = buildCosts.countries[id];
    const own = (cc.items || {})[key];
    const p = BC.priceOf(buildCosts, id, key, rates);
    if (!p) return null;
    const from = own ? "" : p.source.match(/scaled from the (.+?) figure/);
    const basis = !own ? `Scaled from ${from ? from[1] : "another country"}` : p.quoted ? "Listed" : "Guide";
    return { id, name: cc.name, cur: cc.currency, price: p.price, basis, own: !!own, quoted: p.quoted, url: p.url, checked: own ? BC.checkedOf(buildCosts, id, key) : "" };
  };
  const tradeTables = TRADES.map((t) => {
    const rows = countryIds.map((id) => tradeRow(id, t.key)).filter(Boolean).sort((a, b) => (a.price / (rates[a.cur] || 1)) - (b.price / (rates[b.cur] || 1)));
    return `<section class="lb-trade" data-id="${t.key}"><h3>${esc(t.name)}, a day${t.alt ? ` <span class="sub-inline">(${esc(t.alt)})</span>` : ""}</h3><div class="table-wrap"><table class="rates-table mi-table"><thead><tr><th scope="col">Country</th><th scope="col" class="num">Local</th><th scope="col" class="num">US$</th></tr></thead><tbody>${rows.map((x) => `<tr><th scope="row">${esc(x.name)} <span class="tag-${x.quoted && x.own ? "listed" : "guide"}">${esc(x.basis)}</span><span class="sub">${x.checked ? `Checked ${esc(dateL(x.checked))}` : "No price of its own"}${x.url ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">source</a>` : ""}</span></th><td class="num">${money(x.price, x.cur)}</td><td class="num">${usd(x.price, x.cur)}</td></tr>`).join("")}</tbody></table></div></section>`;
  }).join("");
  let houseRows = Object.entries(est).map(([id, e]) => {
    const lab = e.lines.filter((l) => l.group === "Labour");
    const cost = lab.reduce((s, l) => s + (l.cost || 0), 0), days = lab.reduce((s, l) => s + (l.qty || 0), 0);
    const ownAll = TRADES.every((t) => (buildCosts.countries[id].items || {})[t.key]);
    return { id, name: e.country.name, cur: e.currency, cost, days, share: e.total > 0 ? cost / e.total : null, ownAll };
  }).filter((x) => x.cost > 0).sort((a, b) => (a.cost / (rates[a.cur] || 1)) - (b.cost / (rates[b.cur] || 1)));
  // Only countries with all six day rates of their own are ranked; a scaled rate would rank another country's wages.
  const allHouse = houseRows;
  const missingTrades = (id) => TRADES.filter((t) => !(buildCosts.countries[id].items || {})[t.key]).map((t) => t.name.toLowerCase());
  const leftOut = allHouse.filter((x) => !x.ownAll);
  houseRows = allHouse.filter((x) => x.ownAll);
  // Headline comparison: a mason's and a labourer's day, from each country's own published rate.
  const ml = countryIds.map((id) => ({ id, m: tradeRow(id, "mason"), h: tradeRow(id, "hand") })).filter((x) => x.m && x.m.own).sort((a, b) => (a.m.price / (rates[a.m.cur] || 1)) - (b.m.price / (rates[b.m.cur] || 1)));
  const cell = (t) => t && t.own ? `${usd(t.price, t.cur)}<span class="sub">${money(t.price, t.cur)}${t.quoted ? "" : " · guide"}</span>` : `–<span class="sub">no rate of its own</span>`;
  const mlTable = `<div class="table-wrap"><table class="rates-table mi-table"><thead><tr><th scope="col">Country</th><th scope="col" class="num">Mason</th><th scope="col" class="num">Labourer</th></tr></thead><tbody>${ml.map((x) => `<tr><th scope="row"><a href="${link("../../", `cost-to-build/${x.id}/`)}">${esc(buildCosts.countries[x.id].name)}</a><span class="sub">Checked ${esc(dateL(x.m.checked))}</span></th><td class="num">${cell(x.m)}</td><td class="num">${cell(x.h)}</td></tr>`).join("")}</tbody></table></div>`;
  const daysHouse = houseRows.length ? Math.round(houseRows[0].days) : 0;
  const ke = houseRows.find((x) => x.id === "kenya");
  const lbFaq = [
    ["Where is a mason cheapest?", `Of the ${ml.length} countries with a published mason's day rate of their own in our calculator, ${ml[0] ? buildCosts.countries[ml[0].id].name : ""} is the lowest and ${ml[ml.length - 1] ? buildCosts.countries[ml[ml.length - 1].id].name : ""} the highest, in US dollars. Rates differ by town, season and skill, so ask for day rates in writing.`],
    ["How many labour days does a 3-bedroom house take?", `About ${daysHouse} trade-days for a 110 m² one-floor bungalow on the calculator's take-off: masons, labourers, a carpenter, a painter, an electrician and a plumber. A contractor may price labour per square metre or as a labour-only contract instead.`],
    ["What share of the cost is labour?", ke && ke.share ? `In Kenya, labour is about ${Math.round(ke.share * 100)}% of the calculator's receipt for the 110 m² bungalow.` : "It depends on the country; the table shows the share for each."],
    ["Are these minimum wages?", "No. They are the day rates builders charge, from published trade lists, hardware and labour guides or job sites, with the source linked. Our guide to mason and fundi day rates lists the legal minimum wages where we could confirm them."]
  ];
  const lbBody = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../", [[config.siteName, ""], ["Build a house", "cost-to-build/"], ["Labour costs", LB_REL]])}
<h1>Construction labour costs in Africa, country by country</h1>
<p class="lede">What a mason, a labourer, a carpenter, a plumber, an electrician and a painter charge for a day in ${countryIds.length} countries, and what the labour comes to on the same 3-bedroom bungalow. The day rates are the ones in our house calculator, each with its source. Updated ${esc(BUILD_DATE)}.</p>
<h2>A mason's day and a labourer's day</h2>
<p>From each country's own published rate, in US dollars with the local figure underneath. Cheapest mason first.</p>
${mlTable}
<h2>Labour on the same 110 m² bungalow</h2>
<p>About ${daysHouse} trade-days on the calculator's take-off, priced at each country's own day rates. Lowest first, in US dollars.</p>
<div class="table-wrap"><table class="rates-table mi-table"><thead><tr><th scope="col">Country</th><th scope="col" class="num">Labour</th><th scope="col" class="num">US$</th><th scope="col" class="num">Share</th></tr></thead><tbody>${houseRows.map((x) => `<tr><th scope="row"><a href="${link("../../", `cost-to-build/${x.id}/`)}">${esc(x.name)}</a></th><td class="num">${money(x.cost, x.cur)}</td><td class="num">${usd(x.cost, x.cur)}</td><td class="num">${x.share == null ? "–" : Math.round(x.share * 100) + "%"}</td></tr>`).join("")}</tbody></table></div>
<p class="note">"Share" is labour as a part of the calculator's receipt for that house (materials, labour, plot works and the permit; no land and no contractor's fee). Only countries with a published day rate of their own for all six trades are ranked.${leftOut.length ? ` Not ranked yet, because a trade has no rate of its own there and the calculator scales another country's: ${esc(leftOut.map((x) => `${x.name} (${missingTrades(x.id).join(", ")})`).join("; "))}. Their own rates are in the tables below.` : ""}</p>
<h2>Day rates by trade</h2>
${picker("sf-lb-trade", "Trade", TRADES.map((t) => [t.key, t.name]), "mason")}
${tradeTables}
${pickScript("sf-lb-trade", "lb-trade")}
<p class="note"><strong>Listed</strong>: a published day rate for that country. <strong>Guide</strong>: a published guide or a single list, not a market of rates. <strong>Scaled</strong>: no rate of its own yet. US dollars at today's mid-market rate.</p>
<h2>Before you agree a day rate</h2>
<ul>
<li>Write down what a day is: the hours, and whether tools, transport and lunch are included.</li>
<li>Ask whoever is on site to keep a register of names and days, with a photo of the work each week, and pay for days already worked.</li>
<li>Compare a labour-only contract or a price per square metre with the days in the <a href="${link("../../", "cost-to-build/")}">house calculator</a>, line by line.</li>
</ul>
<p>More detail, with minimum wages where we could confirm them: <a href="${link("../../", "guides/build-a-house/mason-and-fundi-day-rates/")}">What masons and fundis charge per day</a>. Materials: <a href="${link("../../", MI_REL)}">Building Materials Price Index</a>.</p>
<h2>Questions</h2>
${faqBlock(lbFaq)}
</article></div></section>`;
  write(LB_REL + "index.html", page({
    prefix: "../../", canonical: LB_REL, buildPage: false, rank: false, og: "home",
    title: `Construction labour costs in Africa: day rates by country · ${config.siteName}`,
    description: `Day rates for masons, labourers, carpenters, plumbers, electricians and painters in ${countryIds.length} African countries, in local money and US dollars, with sources. Updated ${BUILD_DATE}.`,
    jsonld: [crumbs([[config.siteName, ""], ["Build a house", "cost-to-build/"], ["Labour costs", LB_REL]]), faqLd(lbFaq)],
    body: lbBody
  }));
  urls.push(LB_REL);

  // ---------- Free quote checker ----------
  const QT_REL = "cost-to-build/check-your-quote/";
  const curs = [...new Set(["USD", "GBP", "EUR", "CAD"])];
  const units = ["bags", "kg", "tonnes", "pieces", "each", "m2", "m3", "m", "litres", "days", "trips", "lorry"];
  const qtFaq = [
    ["Is my quote sent anywhere?", "No. The check runs on your phone or computer. The page only downloads our public price list; the lines you type are not sent to SendFair or anyone else."],
    ["Which lines can it check?", "Lines we have a local price for in that country: cement, steel, blocks, sand, ballast, roofing sheets and timber, tiles, paint, windows, doors, plumbing and sanitary items, labour days and more. Lines without a like-for-like price, such as an architect's fee or a unit we cannot convert safely, are listed as not checked rather than guessed."],
    ["What do the colours mean?", "Within typical is within 15% of our price. Above typical is 15% to 35% above, and well above is more than 35% above. Below typical is more than 15% below, which can mean a lower grade or something left out. These bands are a prompt for a question, not a verdict on your builder."],
    ["Does a higher price mean I am being overcharged?", "Not on its own. Our prices leave out the contractor's overhead and profit, transport to a far site and small quantities. Use the flagged lines to ask what the extra pays for."]
  ];
  const qtBody = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../", [[config.siteName, ""], ["Build a house", "cost-to-build/"], ["Check your quote", QT_REL]])}
<h1>Check a builder's quote, line by line</h1>
<p class="lede">Type or paste the lines of your quote. Each line is set beside the local price in our house calculator for the same country, with the source and the date, and you get the questions to ask your builder. Free, and nothing you type leaves your device.</p>
<form id="qt-form" class="qt-form" data-root="../../" novalidate>
<div class="qt-top">
<label><span>Country of the build</span><select id="qt-country">${countryIds.map((id) => `<option value="${id}" data-cur="${esc(buildCosts.countries[id].currency)}"${id === "kenya" ? " selected" : ""}>${esc(buildCosts.countries[id].name)}</option>`).join("")}</select></label>
<label><span>Quote currency</span><select id="qt-currency">${curs.map((x) => `<option value="${x}">${x}</option>`).join("")}</select></label>
<label><span>Floor area (m²)</span><input id="qt-m2" type="text" inputmode="decimal" value="110"></label>
<label><span>Floors</span><select id="qt-floors"><option value="1">One floor</option><option value="2">Two floors</option></select></label>
</div>
<h2>The lines of your quote</h2>
<p class="note">Item, quantity, unit and the price for one unit (for example: Cement 50kg, 650, bags, 820).</p>
<div id="qt-rows" class="qt-rows"></div>
<datalist id="qt-units">${units.map((u) => `<option value="${u}">`).join("")}</datalist>
<p class="qt-actions"><button type="button" id="qt-add" class="btn btn-ghost">Add a line</button> <button type="button" id="qt-sample" class="btn btn-ghost">Try a sample quote</button></p>
<details class="qt-paste-box"><summary>Paste from a spreadsheet or a message</summary>
<label for="qt-paste" class="label">One item per line: item, quantity, unit, price each</label>
<textarea id="qt-paste" rows="5" placeholder="Cement 50kg, 650, bags, 820&#10;Y12 steel bars, 3200, kg, 145"></textarea>
<p><button type="button" id="qt-paste-go" class="btn btn-ghost">Add these lines</button></p>
</details>
<p><button type="submit" class="btn">Check my quote</button></p>
<p id="qt-msg" class="qt-msg" aria-live="polite"></p>
</form>
<div id="qt-result" class="qt-result" hidden></div>
<noscript><p>This checker needs JavaScript. You can still compare your quote by hand with the <a href="${link("../../", "cost-to-build/")}">house calculator</a>.</p></noscript>
<h2>How to read the result</h2>
<ul>
<li>Our prices are materials and labour at local seller and published rates, checked ${esc(BUILD_DATE)} for most lines. They do not include the contractor's overhead and profit, which is often 10% to 20%, or delivery to a far site.</li>
<li>A line well above our price is a question to ask, not proof of overcharging. A line well below can mean a lower grade or something left out.</li>
<li>Quantities are compared with the calculator's planning take-off for the floor area you enter. A big gap is worth asking about; it may be a different design.</li>
</ul>
<p>More: <a href="${link("../../", "guides/build-a-house/check-a-contractor-quote/")}">How to check a contractor quote</a> · <a href="${link("../../", "cost-to-build/stage-payments/")}">Plan payments to your builder, stage by stage</a> · <a href="${link("../../", LB_REL)}">Labour costs by country</a></p>
<h2>Questions</h2>
${faqBlock(qtFaq)}
</article></div></section>`;
  write(QT_REL + "index.html", page({
    prefix: "../../", canonical: QT_REL, buildPage: true, rank: false, og: "home", extraJs: "quote-tool.js",
    title: `Check a builder's quote line by line (free) · ${config.siteName}`,
    description: `Compare each line of a house-building quote with local material and labour prices in ${countryIds.length} African countries. Free; the check runs on your device.`,
    jsonld: [crumbs([[config.siteName, ""], ["Build a house", "cost-to-build/"], ["Check your quote", QT_REL]]), faqLd(qtFaq)],
    body: qtBody
  }));
  urls.push(QT_REL);

  // ---------- Delivery times reported by senders ----------
  const DT_REL = "send-money/delivery-times/";
  const provList = Object.values(providers).filter((p) => p && p.id && p.name).sort((a, b) => a.name.localeCompare(b.name));
  const dtBody = `<section class="block page"><div class="wrap"><article class="prose wide">
${crumbNav("../../", [[config.siteName, ""], ["Send money", "send-money-to/"], ["Delivery times", DT_REL]])}
<h1>How long transfers really take: reports from senders</h1>
<p class="lede">These delivery times are reported by people who sent the money. SendFair does not test them. They show the most common answer for a service on a route once at least three senders have reported it in the last two months.</p>
<div id="dt-list" class="dt-list" data-root="../../"><p class="note">Loading the latest reports…</p></div>
<noscript><p>The reports need JavaScript to load.</p></noscript>
<h2>Report your transfer</h2>
<p>It takes ten seconds. We keep only the route, the service and the time it took. No name, no email, no amount.</p>
<form id="dt-form" class="report" novalidate>
<label for="dt-sender" class="label">Sent from</label>
<select id="dt-sender">${corridors.senders.map((s) => `<option value="${esc(s.id)}"${s.id === "uk" ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
<label for="dt-receiver" class="label">Sent to</label>
<select id="dt-receiver">${corridors.receivers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<option value="${esc(r.id)}"${r.id === "kenya" ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select>
<label for="dt-provider" class="label">Service you used</label>
<select id="dt-provider"><option value="">Choose the service</option>${provList.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
<fieldset><legend>How long did it take to arrive?</legend>
<label class="opt"><input type="radio" name="dt-bucket" value="under1h"> Under 1 hour</label>
<label class="opt"><input type="radio" name="dt-bucket" value="sameday"> Same day</label>
<label class="opt"><input type="radio" name="dt-bucket" value="1to2days"> 1&ndash;2 days</label>
<label class="opt"><input type="radio" name="dt-bucket" value="longer"> Longer than 2 days</label>
</fieldset>
<p class="hp" aria-hidden="true"><label>Leave this empty <input type="text" id="dt-website" tabindex="-1" autocomplete="off"></label></p>
<button type="submit" class="btn">Send report</button><p class="report-msg" id="dt-msg" aria-live="polite"></p>
</form>
<h2>How these reports work</h2>
<ul>
<li><strong>User-reported.</strong> Each figure is what senders told us. A provider's own estimate is on its screen, and on our route pages.</li>
<li><strong>Three or more.</strong> A service shows on a route only when at least three people reported it in the last two months. We show the most common answer and how many reports it rests on.</li>
<li><strong>One report a day.</strong> A visitor can report a service on a route once a day. We don't store your IP address; we keep a one-way code for two days to stop repeats.</li>
</ul>
<p><a href="${link("../../", "send-money-to/")}">Compare today's transfers</a> · <a href="${link("../../", "reports/")}">Remittance Cost Index</a></p>
</article></div></section>
<script>(function(){var box=document.getElementById("dt-list"),root=box.getAttribute("data-root");
var C=${JSON.stringify({ s: Object.fromEntries(corridors.senders.map((s) => [s.id, s.label])), r: Object.fromEntries(corridors.receivers.map((r) => [r.id, r.name])), p: Object.fromEntries(provList.map((p) => [p.id, p.name])) }).replace(/</g, "\\u003c")};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function name(rt){var i=rt.indexOf("-"),a=rt.slice(0,i),b=rt.slice(i+1);return (C.s[a]||a)+" to "+(C.r[b]||b)}
fetch(root+"api/reports?all=1",{cache:"no-cache"}).then(function(r){return r.ok?r.json():null}).then(function(d){
if(!d||!d.routes){box.innerHTML='<p class="note">The reports could not load just now. Please try again later.</p>';return}
var rows=[],thin=0;Object.keys(d.routes).forEach(function(rt){var ps=d.routes[rt];Object.keys(ps).forEach(function(p){var x=ps[p];if(x.n>=3)rows.push({rt:rt,p:p,x:x});else thin+=x.n;})});
rows.sort(function(a,b){return name(a.rt).localeCompare(name(b.rt))||b.x.n-a.x.n});
if(!rows.length){box.innerHTML='<p><strong>No route has three reports yet.</strong> '+(d.total?d.total+" report"+(d.total===1?" has":"s have")+" come in so far, spread across routes and services. ":"")+'When three senders report the same service on the same route, it appears here. Add yours below.</p>';return}
box.innerHTML='<div class="table-wrap"><table class="rates-table mi-table"><caption>User-reported, last two months</caption><thead><tr><th scope="col">Route and service</th><th scope="col">Most common</th><th scope="col" class="num">Reports</th></tr></thead><tbody>'+rows.map(function(o){return '<tr><th scope="row">'+esc(name(o.rt))+'<span class="sub">'+esc(C.p[o.p]||o.p)+'</span></th><td>'+esc(o.x.typical)+'</td><td class="num">'+o.x.n+'</td></tr>'}).join("")+'</tbody></table></div>'+(thin?'<p class="note">'+thin+' more report'+(thin===1?" is":"s are")+' on routes and services with fewer than three so far.</p>':'');
}).catch(function(){box.innerHTML='<p class="note">The reports could not load just now. Please try again later.</p>'});
var f=document.getElementById("dt-form"),m=document.getElementById("dt-msg");
f.addEventListener("submit",function(e){e.preventDefault();var p=document.getElementById("dt-provider").value,b=f.querySelector('input[name="dt-bucket"]:checked');
if(!p){m.textContent="Choose the service you used.";return}if(!b){m.textContent="Choose how long it took.";return}
var route=document.getElementById("dt-sender").value+"-"+document.getElementById("dt-receiver").value;m.textContent="Sending…";
fetch(root+"api/report",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({route:route,provider:p,bucket:b.value,website:document.getElementById("dt-website").value})}).then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(o){m.textContent=o.ok?"Thank you. Your report is counted.":(o.j&&o.j.error)||"That did not go through. Please try again.";if(o.ok)f.reset();}).catch(function(){m.textContent="That did not go through. Check your connection and try again."});});
})();</script>`;
  write(DT_REL + "index.html", page({
    prefix: "../../", canonical: DT_REL, rank: false, og: "home",
    // Stays out of search and the sitemap until there are reports worth reading (an empty table is a thin page).
    noindex: true,
    title: `How long transfers take: delivery times reported by senders · ${config.siteName}`,
    description: "Real delivery times for money transfers to Africa, as reported by the people who sent them. User-reported, shown once three senders report the same service on a route.",
    jsonld: [crumbs([[config.siteName, ""], ["Send money", "send-money-to/"], ["Delivery times", DT_REL]])],
    body: dtBody
  }));
}

const capFirst = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
