// Growth pack 3 (6 Dec 2026): pages competitors rank with that SendFair did not have.
// Deals, receiving guides, best apps, "is it safe" pages, Swahili hubs,
// mobile money charges calculators, bank codes, house-size pages, a printable cost list and
// diaspora mortgages. Every fact comes from data/*.json, which cites its source and date.
import fs from "node:fs";
import path from "node:path";

const readJson = (root, f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));

// Countries with mostly published local building prices (same rule as the question pages).
export const HOUSE_SIZE_COUNTRIES = ["kenya", "nigeria", "ghana", "uganda", "tanzania"];
export const LAYOUTS = { 1: "one bedroom, a bathroom, a living room and a kitchen", 2: "two bedrooms, one bathroom, a living and dining room and a kitchen", 3: "three bedrooms (one usually en-suite), two bathrooms, a living and dining room and a kitchen", 4: "four bedrooms (one or two en-suite), three bathrooms, a living room, a dining room and a kitchen", 5: "five bedrooms (two en-suite), three or four bathrooms, a living room, a dining room, a kitchen and a store" };

export function loadGrowthData(root) {
  return {
    deals: readJson(root, "data/deals.json"),
    receive: readJson(root, "data/receive-guides.json"),
    regulators: readJson(root, "data/regulators.json"),
    mortgages: readJson(root, "data/mortgages.json"),
    banks: readJson(root, "data/bank-codes.json"),
    wallets: readJson(root, "data/mobile-money.json")
  };
}

// Links for the country hub page ("More for Kenya").
// bestApps: false when the country has under two services checked today, so its "best apps" page
// is not built (DR Congo on 10 Dec 2026 had a dead link otherwise).
export function moreLinksFor(G, rid, { bestApps = true } = {}) {
  const out = [];
  if (G.receive.countries[rid]) out.push([`How to receive money from abroad in ${cap(rid)}`, `guides/receive-money/${rid}/`]);
  if (bestApps) out.push([`Best apps to send money to ${cap(rid)}`, `best-apps-to-send-money-to/${rid}/`]);
  if (G.banks.countries[rid]) out.push([`${cap(rid)} bank codes and SWIFT codes`, `bank-codes/${rid}/`]);
  for (const w of G.wallets.wallets) if (w.country === rid) out.push([`${w.name} charges calculator`, `tools/${w.id}-charges/`]);
  if (G.mortgages.products.some((p) => p.country === rid)) out.push([`Diaspora mortgages in ${cap(rid)}`, `guides/diaspora-mortgages/${rid}/`]);
  if (HOUSE_SIZE_COUNTRIES.includes(rid)) out.push([`Cost to build a 3-bedroom house in ${cap(rid)}`, `cost-to-build/${rid}/3-bedroom/`]);
  if (SW_RECEIVERS.includes(rid)) out.push([`Kwa Kiswahili: tuma pesa ${cap(rid)}`, `sw/tuma-pesa/${rid}/`]);
  return out;
}
const cap = (id) => ({ ivorycoast: "Côte d'Ivoire", drc: "DR Congo", southafrica: "South Africa" }[id] || id.charAt(0).toUpperCase() + id.slice(1));

const SW_RECEIVERS = ["kenya", "tanzania", "uganda"];
const SW_SENDER = { uk: "Uingereza", us: "Marekani", canada: "Kanada", australia: "Australia", europe: "Ulaya" };
const SW_MONTHS = ["Januari", "Februari", "Machi", "Aprili", "Mei", "Juni", "Julai", "Agosti", "Septemba", "Oktoba", "Novemba", "Desemba"];

export function writeGrowthPages(c, G) {
  const { page, write, link, esc, plain, R, BC, buildCosts, midmarket, corridors, receiverById, senderById, providers, routeContext,
    history, config, site, urls, crumbs, faqLd, crumbNav, faqBlock, waChannel, fitTitle, fitDescription, joinList, dateLong, NOW, hubPath,
    corridorPath, MONTH_SHORT, coverage } = c;
  const year = new Date(NOW).getUTCFullYear();
  const pname = (id) => (providers[id] && providers[id].name) || id;
  const ext = (u, t) => `<a href="${esc(u)}" target="_blank" rel="nofollow noopener">${esc(t)}</a>`;
  const article = (prefix, trail, inner) => `<section class="block page"><div class="wrap"><article class="prose wide">\n${crumbNav(prefix, trail)}\n${inner}\n</article></div></section>`;
  const money = (v, cur, d) => plain(R.money(v, cur, d));
  const amtOf = (s) => config.defaultAmounts[s.currency];
  const made = [];
  const put = (rel, opts, index = true) => {
    write(rel + "index.html", page({ canonical: rel, og: "home", rank: false, ...opts }));
    if (index && !opts.noindex) urls.push(rel);
    made.push(rel);
  };

  // ---------- 1. Deals: new-customer and referral offers ----------
  const dealsAge = (NOW - Date.parse(G.deals.checked)) / 864e5;
  const dealsStale = dealsAge > 45;
  const routeText = (o) => {
    const s = o.senders.includes("all") ? "Any country" : o.senders.map((x) => (senderById[x] && senderById[x].label) || x).join(", ");
    const r = o.receivers.includes("all") ? "any country" : o.receivers.map(cap).join(", ");
    return `${s} to ${r}`;
  };
  const withOffers = G.deals.providers.filter((p) => p.offers && p.offers.length);
  for (const p of G.deals.providers) {
    const rel = `deals/${p.id}/`, prefix = "../../", name = pname(p.id);
    const trail = [[config.siteName, ""], ["Deals", "deals/"], [name, rel]];
    const rows = (p.offers || []).map((o) => `<tr><th scope="row">${esc(routeText(o))}</th><td><strong>${esc(o.headline)}</strong><br><span class="muted">${esc(o.details)}</span>${o.code ? `<br>Code: <code>${esc(o.code)}</code>` : ""}</td><td>${o.url ? ext(o.url, "Terms on " + name) : ""}</td></tr>`).join("");
    const lead = p.offers && p.offers.length
      ? `${name} shows ${p.offers.length === 1 ? "one offer" : p.offers.length + " offers"} for new customers or invited friends on its own website. A welcome rate ends after the first transfer, so also compare the standard rate below.`
      : `We found no public new-customer offer from ${name} on its own website on ${G.deals.checked}. Offers in the app or by invitation may still exist.`;
    const faqs = [
      [`Does ${name} have a promo code?`, p.offers && p.offers.some((o) => o.code) ? `Yes: ${p.offers.filter((o) => o.code).map((o) => o.code).join(", ")}, as shown on ${name}'s website. Check the terms before you send.` : `${name} doesn't publish a code on its website at the moment. ${p.offers && p.offers.length ? "Its current offers apply automatically or through a friend's invite." : ""}`.trim()],
      [`Is a first-transfer offer the best deal?`, `Only for the first transfer. After that you pay the standard rate and fee, so compare what arrives on each transfer, not the welcome rate.`],
      [`How do I get the offer?`, `Open ${name}'s own page linked above, sign up as a new customer, and check the minimum amount and the countries the offer covers.`]
    ];
    put(rel, { prefix, noindex: dealsStale,
      title: fitTitle([`${name} promo code and new-customer offers (${MONTH_SHORT})`, `${name} promo code and offers (${MONTH_SHORT})`, `${name} offers (${MONTH_SHORT})`]),
      description: fitDescription([`${name} offers for sending money to Africa, read from ${name}'s own website on ${G.deals.checked}: ${(p.offers || []).map((o) => o.headline).slice(0, 2).join("; ") || "no public offer right now"}.`, `${name} new-customer and referral offers for transfers to Africa, checked ${G.deals.checked}.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>${esc(name)} promo codes and offers</h1>
<p class="lede"><strong>${esc(lead)}</strong> Checked ${esc(G.deals.checked)}. We list only what the provider's own page shows: no made-up codes.</p>
${rows ? `<div class="table-wrap"><table class="rates-table"><caption>${esc(name)} offers</caption><thead><tr><th scope="col">Route</th><th scope="col">Offer</th><th scope="col">Source</th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}
<h2>Compare the standard rate</h2>
<p>A welcome offer helps once. On every later transfer, the service that delivers the most changes from day to day. <a href="${link(prefix, "send-money-to/")}">Compare what arrives today</a> or read <a href="${link(prefix, "guides/send-money/first-transfer-promotions/")}">how first-transfer promotions work</a>.</p>
<h2>Questions</h2>${faqBlock(faqs)}
<p><a href="${link(prefix, "deals/")}">All providers' offers</a></p>`) });
  }
  {
    const rel = "deals/", prefix = "../", trail = [[config.siteName, ""], ["Deals", rel]];
    const list = G.deals.providers.map((p) => `<tr><th scope="row"><a href="${link(prefix, `deals/${p.id}/`)}">${esc(pname(p.id))}</a></th><td>${p.offers && p.offers.length ? `${p.offers.length === 1 ? "1 offer" : p.offers.length + " offers"}: ${esc([...new Set(p.offers.map((o) => o.headline))].slice(0, 2).join(" · "))}${p.offers.length > 2 ? ` <a href="${link(prefix, `deals/${p.id}/`)}">See all ${p.offers.length}</a>` : ""}` : '<span class="muted">No public offer found</span>'}</td></tr>`).join("");
    put(rel, { prefix, noindex: dealsStale,
      title: `Money transfer promo codes and offers for Africa (${MONTH_SHORT}) · ${config.siteName}`,
      description: `New-customer and referral offers from ${withOffers.length} money transfer services to Africa, read from each provider's own website on ${G.deals.checked}. No made-up codes.`,
      jsonld: [crumbs(trail)],
      body: article(prefix, trail, `<h1>Money transfer promo codes and offers</h1>
<p class="lede"><strong>${withOffers.length} of ${G.deals.providers.length} services show a new-customer or invite offer on their own website.</strong> Checked ${esc(G.deals.checked)}. Welcome rates apply once; after that, compare the standard rate.</p>
<div class="table-wrap"><table class="rates-table"><thead><tr><th scope="col">Service</th><th scope="col">Current offers</th></tr></thead><tbody>${list}</tbody></table></div>
<p>${esc(G.deals.note || "")}</p>
<p><a class="btn" href="${link(prefix, "send-money-to/")}">Compare what arrives today</a></p>`) });
  }

  // ---------- 2. Receiving guides ----------
  const TOPIC = { bank: "Into a bank account", mobile: "To mobile money", cash: "Cash pickup", domiciliary: "Dollar (foreign currency) accounts", id: "ID you need", tax: "Tax and levies" };
  for (const [rid, facts] of Object.entries(G.receive.countries)) {
    const r = receiverById[rid]; if (!r) continue;
    const rel = `guides/receive-money/${rid}/`, prefix = "../../../";
    const trail = [[config.siteName, ""], ["Guides", "guides/"], ["Receive money", "guides/receive-money/"], [r.name, rel]];
    const srcs = [];
    const cite = (f) => { let i = srcs.findIndex((x) => x[0] === f.source); if (i < 0) { srcs.push([f.source, f.sourceTitle || f.source]); i = srcs.length - 1; } return `<sup><a href="#src-${i + 1}">${i + 1}</a></sup>`; };
    const groups = Object.keys(TOPIC).filter((t) => facts.some((f) => f.topic === t)).map((t) => `<h2>${esc(TOPIC[t])}</h2><ul>${facts.filter((f) => f.topic === t).map((f) => `<li>${esc(f.fact)} ${cite(f)}</li>`).join("")}</ul>`).join("\n");
    const wallet = G.wallets.wallets.find((w) => w.country === rid);
    const ways = Object.entries(r.payout || {}).map(([k, v]) => `<li><strong>${esc(R.LABEL[k] || k)}:</strong> ${esc(v)}</li>`).join("");
    const faqs = [
      [`How can my family receive money from abroad in ${r.name}?`, `Into a bank account, to mobile money or as cash pickup, depending on the service the sender uses. ${facts.find((f) => f.topic === "bank") ? facts.find((f) => f.topic === "bank").fact : ""}`.trim()],
      [`What ID is needed to receive money in ${r.name}?`, (facts.find((f) => f.topic === "id") || { fact: "A valid government ID and the transfer reference. Check with the paying agent." }).fact],
      [`Does it cost anything to receive?`, rid === "kenya" ? "Safaricom says receiving international money into M-PESA is free; normal M-PESA charges apply when you withdraw or send it on." : "The sender usually pays the fees. Check the payout agent or wallet's own charges for cashing out."]
    ];
    put(rel, { prefix,
      title: fitTitle([`How to receive money from abroad in ${r.name} (${year})`, `Receive money from abroad in ${r.name} (${year})`]) + ` · ${config.siteName}`,
      description: fitDescription([`How families in ${r.name} receive money from abroad: bank, mobile money, cash pickup, ID needed and the latest rules, with official sources.`, `Receiving money from abroad in ${r.name}: bank, mobile money, cash and ID rules.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>How to receive money from abroad in ${esc(r.name)}</h1>
<p class="lede"><strong>For the family at home:</strong> the ways money arrives in ${esc(r.name)}, what to bring, and the rules that changed recently. Each fact links to its source. Checked ${esc(G.receive.checked)}.</p>
${ways ? `<h2>Ways to receive</h2><ul>${ways}</ul>` : ""}
${groups}
${wallet ? `<p><a class="btn" href="${link(prefix, `tools/${wallet.id}-charges/`)}">${esc(wallet.name)} charges calculator</a></p>` : ""}
<h2>For the sender</h2>
<p><a href="${link(prefix, hubPath(r))}">Compare what arrives in ${esc(r.name)} today</a>${G.banks.countries[rid] ? ` · <a href="${link(prefix, `bank-codes/${rid}/`)}">${esc(r.name)} bank codes</a>` : ""}</p>
${waChannel()}
<h2>Questions</h2>${faqBlock(faqs)}
<h2>Sources</h2><ol>${srcs.map(([u, t], i) => `<li id="src-${i + 1}">${ext(u, t)}</li>`).join("")}</ol>
<p class="muted">General information, not legal or financial advice. Rules change: check with the bank, wallet or agent.</p>`) });
  }
  put("guides/receive-money/", { prefix: "../../", title: `How to receive money from abroad in Africa · ${config.siteName}`,
    description: "Guides for families receiving money from abroad in Nigeria, Kenya and Ghana: bank, mobile money, cash pickup, ID and the latest rules.",
    jsonld: [crumbs([[config.siteName, ""], ["Guides", "guides/"], ["Receive money", "guides/receive-money/"]])],
    body: article("../../", [[config.siteName, ""], ["Guides", "guides/"], ["Receive money", "guides/receive-money/"]], `<h1>Receiving money from abroad</h1><p class="lede">What the family at home needs to know, country by country, with official sources.</p><h2>The three ways money arrives</h2><ul><li><strong>Bank deposit</strong>: paid into a bank account. The name the sender types must match the name on the account.</li><li><strong>Mobile money</strong>: paid into a mobile wallet. Wallets have balance and daily limits, and cashing out at an agent usually costs a fee.</li><li><strong>Cash pickup</strong>: collected at an agent or bank branch with a valid ID and the transfer reference number.</li></ul><h2>Tips for the person receiving</h2><ul><li>Give the sender your name exactly as it appears on your ID or account.</li><li>Ask for the transfer reference or tracking number, and never share a one-time code with anyone who calls you.</li><li>Check the amount that should arrive in your currency, so you can spot a missing fee or a wrong rate.</li></ul><h2>Pick the country</h2><ul class="route-links">${Object.keys(G.receive.countries).filter((x) => receiverById[x]).map((x) => `<li><a href="${link("../../", `guides/receive-money/${x}/`)}">${esc(receiverById[x].name)}</a></li>`).join("")}</ul>`) });

  // ---------- 3. Best apps per country (from rankings and history) ----------
  const days = Object.keys(history.days || {}).sort().slice(-30);
  for (const r of corridors.receivers) {
    const senders = corridors.senders.filter((s) => s.region !== "gulf");
    const today = senders.map((s) => { const ctx = routeContext(s, r, "../../", amtOf(s)); const fresh = ctx.rows.filter((x) => !x.stale); return { s, ctx, fresh }; }).filter((x) => x.fresh.length);
    if (!today.length) continue;
    const wins = {}, routesFor = {}, mobile = {}, speeds = {}, payoutKnown = {};
    for (const d of days) for (const s of senders) { const h = history.days[d][`${s.id}-${r.id}`]; if (h && h.by) for (const id of h.by) wins[id] = (wins[id] || 0) + 1; }
    for (const t of today) for (const x of t.fresh) { (routesFor[x.p.id] = routesFor[x.p.id] || new Set()).add(t.s.id); if ((x.q.payout || []).length) payoutKnown[x.p.id] = 1; if ((x.q.payout || []).includes("mobile")) mobile[x.p.id] = 1; if (x.q.speed) speeds[x.p.id] = x.q.speed; }
    const ids = Object.keys(routesFor).sort((a, b) => (wins[b] || 0) - (wins[a] || 0) || routesFor[b].size - routesFor[a].size);
    if (ids.length < 2) continue;
    const rel = `best-apps-to-send-money-to/${r.id}/`, prefix = "../../";
    const trail = [[config.siteName, ""], ["Send money to", "send-money-to/"], [r.name, hubPath(r)], ["Best apps", rel]];
    const rowsHtml = ids.map((id, i) => { const p = providers[id] || {}; const rt = p.rating; return `<tr><td>${i + 1}</td><th scope="row">${esc(pname(id))}</th><td>${wins[id] || 0}</td><td>${esc([...routesFor[id]].map((x) => senderById[x].short).join(", "))}</td><td>${mobile[id] ? "Yes" : payoutKnown[id] ? "No" : "Not stated"}</td><td>${rt ? `${rt.score}/5` : "–"}</td></tr>`; }).join("");
    const lead = today.map((t) => { const top = t.fresh[0]; const L = R.leaders(t.ctx.rows); return `from ${t.s.short}, ${L.length > 1 ? R.names(L) + " (tied)" : top.p.name}`; });
    const top1 = ids[0];
    const faqs = [
      [`What is the best app to send money to ${r.name}?`, `Over the last ${days.length} days, ${pname(top1)} delivered the most on ${wins[top1] || 0} route-days. Today: ${lead.join("; ")}. The best one changes, so compare on the day you send.`],
      [`Which apps pay to mobile money in ${r.name}?`, Object.keys(mobile).length ? `${joinList(Object.keys(mobile).map(pname))} paid out to mobile money in today's check.` : `None of today's checked services listed mobile money for ${r.name}.`],
      [`How is this list ranked?`, `By how often each service delivered the most money after fees and the exchange-rate margin, across all sending countries, over the last ${days.length} days of SendFair checks. No service pays to be ranked.`]
    ];
    // No mobile-money detail for this country in today's check: the page would only repeat the route tables,
    // so it stays readable but out of search results and the sitemap (AdSense review, December 2026).
    const noMobile = !Object.keys(payoutKnown).length || (r.payout && r.payout.mobile && !Object.keys(mobile).length);
    put(rel, { prefix, noindex: noMobile ? "follow" : false,
      title: fitTitle([`Best apps to send money to ${r.name} (${MONTH_SHORT}): ranked`, `Best apps to send money to ${r.name} (${MONTH_SHORT})`, `Best apps to send money to ${r.name}`]),
      description: fitDescription([`${pname(top1)} topped the ranking for ${r.name} most often in the last ${days.length} days. Every app ranked by what actually arrives, with mobile money and ratings.`, `Apps ranked by what arrives in ${r.name} over the last ${days.length} days of checks.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>Best apps to send money to ${esc(r.name)}</h1>
<p class="lede"><strong>${esc(pname(top1))} topped the ranking most often</strong> over the last ${days.length} days of SendFair checks. Ranked by results, not by adverts. Today: ${esc(lead.join("; "))}.</p>
<div class="table-wrap"><table class="rates-table"><caption>Apps sending to ${esc(r.name)}, last ${days.length} days</caption><thead><tr><th scope="col">#</th><th scope="col">App</th><th scope="col">Days it gave the most</th><th scope="col">Sends from</th><th scope="col">Mobile money</th><th scope="col">Trustpilot</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<p class="muted">"Days it gave the most" counts each sending country and day where the app delivered the most for a typical amount. Ties count for each app.</p>
<h2>Compare today, by where you send from</h2>
<ul class="route-links">${today.map((t) => `<li><a href="${link(prefix, corridorPath(t.s, r))}">${esc(t.s.label)} to ${esc(r.name)}</a></li>`).join("")}</ul>
<h2>Questions</h2>${faqBlock(faqs)}`) });
  }

  const reg = Object.fromEntries(G.regulators.providers.map((x) => [x.id, x]));
  // ---------- 4b. "Is X safe?" pages ----------
  for (const g of G.regulators.providers) {
    if (!providers[g.id]) continue;
    const name = pname(g.id), p = providers[g.id];
    const rel = `providers/${g.id}/is-it-safe/`, prefix = "../../../";
    const trail = [[config.siteName, ""], [name, `providers/${g.id}/`], ["Is it safe?", rel]];
    const facts = [
      g.fcaRef && `<li><strong>UK:</strong> ${esc(g.ukEntity)} is an ${esc(g.fcaType)} regulated by the Financial Conduct Authority, reference ${esc(g.fcaRef)}. ${ext(g.fcaSource, "Check the register")}</li>`,
      g.usLicence && `<li><strong>US:</strong> ${esc(g.usLicence)} ${ext(g.usSource, "Licences")}</li>`,
      g.founded && `<li><strong>Founded:</strong> ${esc(g.founded)}${g.hq ? `. Headquarters: ${esc(g.hq)}` : ""}. ${ext(g.aboutSource, "Source")}</li>`,
      p.rating && `<li><strong>Customer rating:</strong> ${p.rating.score}/5 (${esc(p.rating.label || "")}) on Trustpilot from ${Number(p.rating.reviews || 0).toLocaleString("en-GB")} reviews, checked ${esc(String(p.rating.checkedAt || "").slice(0, 10))}.</li>`
    ].filter(Boolean).join("");
    const faqs = [
      [`Is ${name} safe and legit?`, `${name} is a licensed money transfer service: ${g.ukEntity} is regulated by the UK Financial Conduct Authority (reference ${g.fcaRef}). Licensing means the firm must safeguard customers' money and follow anti-fraud rules; it does not protect you from sending to a scammer.`],
      [`Is my money protected with ${name}?`, `Payment and e-money firms must safeguard customer funds, but this is not the same as bank deposit insurance. Send only to people you know.`],
      [`How do I avoid scams when using ${name}?`, `Only send to people you know in person, never to someone who contacted you first, and never share a one-time code. Real companies don't ask you to send money to "unlock" a prize or a job.`]
    ];
    put(rel, { prefix,
      title: fitTitle([`Is ${name} safe? Licences and ratings (${year})`, `Is ${name} safe and legit? (${year})`]) + ` · ${config.siteName}`,
      description: fitDescription([`Is ${name} safe? ${g.ukEntity} is FCA-regulated (ref ${g.fcaRef}). Licences, ratings and how to avoid scams when sending money to Africa.`, `Is ${name} safe? Who licenses it, its app ratings and how to spot scams when you send money to Africa. Checked ${new Date(G.regulators.checked + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.`, `Is ${name} safe? Who licenses it, its app ratings and how to spot scams when you send money to Africa.`, `Is ${name} safe? Its licences, ratings and scam tips.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>Is ${esc(name)} safe?</h1>
<p class="lede"><strong>Yes, ${esc(name)} is a licensed and regulated money transfer service.</strong> Here is who regulates it, with links to check for yourself. Checked ${esc(G.regulators.checked)}.</p>
<ul>${facts}</ul>
<h2>What regulation does and doesn't do</h2>
<p>A regulated firm must keep customers' money separate from its own and follow anti-fraud and identity checks. It can't stop you sending money to a scammer. If someone you haven't met asks you to send money, stop.</p>
<p><a href="${link(prefix, "guides/send-money/avoid-transfer-scams/")}">How to avoid transfer scams</a> · <a href="${link(prefix, `providers/${g.id}/`)}">${esc(name)}'s rates on every route</a></p>
<h2>Questions</h2>${faqBlock(faqs)}`) });
  }

  // ---------- 5. Swahili hubs ----------
  const swDate = (() => { const d = new Date(NOW); return `${d.getUTCDate()} ${SW_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; })();
  const swMonth = (() => { const d = new Date(NOW); return `${SW_MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; })();
  for (const rid of SW_RECEIVERS) {
    const r = receiverById[rid]; if (!r) continue;
    const rel = `sw/tuma-pesa/${rid}/`, prefix = "../../../";
    const blocks = corridors.senders.filter((s) => SW_SENDER[s.id]).map((s) => {
      const ctx = routeContext(s, r, prefix, amtOf(s)); const fresh = ctx.rows.filter((x) => !x.stale).slice(0, 5);
      if (!fresh.length) return "";
      return `<h2>Kutoka ${esc(SW_SENDER[s.id])}</h2><div class="table-wrap"><table class="rates-table"><caption>${esc(money(ctx.amount, s.currency, 0))} kwenda ${esc(r.name)}</caption><thead><tr><th scope="col">Huduma</th><th scope="col">Kinachofika</th><th scope="col">Kiwango</th><th scope="col">Ada</th></tr></thead><tbody>${fresh.map((x) => `<tr><th scope="row">${esc(x.p.name)}</th><td><strong>${esc(money(x.gets, r.currency))}</strong></td><td>${esc(R.rateStr(x.ev.rate))}</td><td>${esc(x.q.feeFixed || x.q.feePct ? R.feeStr(x.q, s.currency).replace(/^Fee /, "") : "Hakuna")}</td></tr>`).join("")}</tbody></table></div><p><a href="${link(prefix, corridorPath(s, r))}">Linganisha kwa undani (Kiingereza)</a></p>`;
    }).filter(Boolean).join("\n");
    if (!blocks) continue;
    const first = corridors.senders.filter((s) => SW_SENDER[s.id]).map((s) => ({ s, ctx: routeContext(s, r, prefix, amtOf(s)) })).find((x) => x.ctx.rows.some((y) => !y.stale));
    const top = first.ctx.rows.find((y) => !y.stale);
    const answer = `Leo kutoka ${SW_SENDER[first.s.id]}, ${top.p.name} inafikisha ${money(top.gets, r.currency)} kwa ${money(first.ctx.amount, first.s.currency, 0)}.`;
    const faqs = [
      [`Njia nafuu zaidi ya kutuma pesa ${r.name} ni ipi?`, `${answer} Huduma bora hubadilika kila siku, kwa hiyo linganisha siku unayotuma.`],
      [`Kwa nini tunalinganisha kiasi kinachofika?`, `Ada ndogo au "bila ada" haimaanishi bei nafuu: huduma nyingi huongeza faida kwenye kiwango cha ubadilishaji. Kiasi kinachofika ndicho kipimo cha kweli.`],
      [`Je, naweza kutuma moja kwa moja kwenye pesa za simu?`, `Ndiyo. Huduma nyingi hulipa kwenye M-Pesa, Airtel Money au MTN MoMo. Hakikisha jina na nambari ya simu ni sahihi.`]
    ];
    const alts = [{ lang: "sw", href: `${site}/${rel}` }, { lang: "en", href: `${site}/${hubPath(r)}` }, { lang: "x-default", href: `${site}/${hubPath(r)}` }];
    put(rel, { prefix, lang: "sw", alternates: alts,
      title: fitTitle([`Tuma pesa ${r.name}: huduma nafuu leo (${swMonth})`, `Tuma pesa ${r.name}: viwango vya leo`]),
      description: fitDescription([`${answer} Linganisha huduma zote kwa kiasi kinachofika baada ya ada na kiwango cha ubadilishaji.`, answer]),
      jsonld: [faqLd(faqs)],
      body: `<section class="block page"><div class="wrap"><article class="prose wide">
<h1>Tuma pesa ${esc(r.name)}: huduma nafuu leo</h1>
<p class="lede"><strong>${esc(answer)}</strong> Tunapanga huduma kwa kiasi kinachomfikia mpokeaji baada ya ada na tofauti ya kiwango cha ubadilishaji. Imekaguliwa ${esc(swDate)}.</p>
${blocks}
<h2>Kabla ya kutuma</h2>
<ul><li>Tumia jina kama lilivyosajiliwa kwenye akaunti au pesa za simu.</li><li>Andika nambari ya simu pamoja na msimbo wa nchi, na uikague mara mbili.</li><li>Kwa kiasi kikubwa, kama malipo ya fundi, angalia kikomo cha pesa za simu au tuma benki.</li></ul>
<h2>Maswali</h2>${faqBlock(faqs)}
<p><a href="${link(prefix, hubPath(r))}">Read in English</a> · ${SW_RECEIVERS.filter((x) => x !== rid).map((x) => `<a href="${link(prefix, `sw/tuma-pesa/${x}/`)}">Tuma pesa ${esc(receiverById[x].name)}</a>`).join(" · ")}</p>
</article></div></section>` });
  }

  // ---------- 6. Mobile money charges calculators ----------
  const bestTo = (rid) => { const r = receiverById[rid]; return corridors.senders.filter((s) => s.region !== "gulf").map((s) => { const ctx = routeContext(s, r, "../../", amtOf(s)); const top = ctx.rows.find((x) => !x.stale && (x.q.payout || []).includes("mobile")); return top ? { s, amount: ctx.amount, gets: top.gets, name: top.p.name } : null; }).filter(Boolean); };
  const BAND_LABEL = { send: "Send to a registered user", sendOtherNetworks: "Send to other networks", withdraw: "Withdraw at an agent", atm: "Withdraw at an ATM", sendToBank: "Send to a bank" };
  for (const w of G.wallets.wallets) {
    const r = receiverById[w.country]; if (!r) continue;
    const rel = `tools/${w.id}-charges/`, prefix = "../../";
    const trail = [[config.siteName, ""], ["Tools", "tools/"], [`${w.name} charges`, rel]];
    const kinds = Object.keys(BAND_LABEL).filter((k) => (w.bands[k] || []).length);
    const tables = kinds.map((k) => `<h3>${esc(BAND_LABEL[k])}</h3><div class="table-wrap"><table class="rates-table"><thead><tr><th scope="col">Amount (${esc(w.currency)})</th><th scope="col">Charge (${esc(w.currency)})</th></tr></thead><tbody>${w.bands[k].map((b) => `<tr><td>${b.min.toLocaleString("en-GB")} – ${b.max.toLocaleString("en-GB")}</td><td>${b.fee === 0 ? "Free" : b.fee.toLocaleString("en-GB")}</td></tr>`).join("")}</tbody></table></div>`).join("");
    const tax = (w.bands.withdrawTax || []).length ? `<p class="note">MTN's withdrawal table excludes the government's 0.5% withdrawal tax; ${esc(w.name)} shows it separately.</p>` : "";
    const after = bestTo(w.country).map((x) => { const band = (w.bands.withdraw || []).find((b) => x.gets >= b.min && x.gets <= b.max); return `<tr><th scope="row">${esc(x.s.short)}</th><td>${esc(money(x.amount, x.s.currency, 0))} with ${esc(x.name)}</td><td>${esc(money(x.gets, r.currency))}</td><td>${band ? esc(money(band.fee, r.currency, 0)) : "Above the limit"}</td><td><strong>${band ? esc(money(x.gets - band.fee, r.currency)) : "–"}</strong></td></tr>`; }).join("");
    const lim = w.limits || {};
    const limText = [lim.perTransaction && `${money(lim.perTransaction, w.currency, 0)} per transaction`, lim.daily && `${money(lim.daily, w.currency, 0)} a day`, lim.balance && `${money(lim.balance, w.currency, 0)} maximum balance`].filter(Boolean).join(", ");
    const data = JSON.stringify(Object.fromEntries(kinds.map((k) => [k, w.bands[k].map((b) => [b.min, b.max, b.fee])])));
    const faqs = [
      [`How much does ${w.name} charge to withdraw?`, `${w.name} withdrawal charges at an agent run from ${money(w.bands.withdraw[0].fee, w.currency, 0)} to ${money(w.bands.withdraw[w.bands.withdraw.length - 1].fee, w.currency, 0)} depending on the amount, per ${w.operator}'s published tariff.`],
      [`Is it free to receive money from abroad on ${w.name}?`, w.receivingFree ? `Yes, ${w.operator} says receiving international transfers is free. Charges apply when you withdraw or send the money on.` : `Check with ${w.operator}; the receiving charge was not published.`],
      ...(limText ? [[`What are the ${w.name} limits?`, `${limText}.`]] : [])
    ];
    const kindOpts = kinds.map((k) => `<option value="${k}">${esc(BAND_LABEL[k])}</option>`).join("");
    put(rel, { prefix,
      title: fitTitle([`${w.name} charges calculator (${year}): withdraw and send`, `${w.name} charges calculator (${year})`]) + ` · ${config.siteName}`,
      description: fitDescription([`Work out ${w.name} withdrawal and sending charges from ${w.operator}'s published tariff, and see what your family keeps after cashing out money from abroad.`, `${w.name} charges calculator from ${w.operator}'s published tariff.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>${esc(w.name)} charges calculator</h1>
<p class="lede"><strong>Type an amount to see the ${esc(w.name)} charge.</strong> From ${esc(w.operator)}'s published tariff${w.effective ? `, in force since ${esc(w.effective)}` : ""}. ${ext(w.source, w.sourceTitle || "Source")}</p>
<div class="build-controls" id="mm-calc" data-bands='${esc(data)}' data-cur="${esc(w.currency)}">
<label>Amount (${esc(w.currency)}) <input id="mm-amount" type="number" min="1" step="1" value="10000" inputmode="numeric"></label>
<label>Transaction <select id="mm-kind">${kindOpts}</select></label>
</div>
<p class="big-number" id="mm-out" aria-live="polite"></p>
<script>(function(){var box=document.getElementById("mm-calc"),B=JSON.parse(box.getAttribute("data-bands")),cur=box.getAttribute("data-cur"),a=document.getElementById("mm-amount"),k=document.getElementById("mm-kind"),o=document.getElementById("mm-out");var kind0=B.withdraw?"withdraw":Object.keys(B)[0];k.value=kind0;
function f(n){return n.toLocaleString("en-GB")}function run(){var v=Math.round(Number(a.value)||0),list=B[k.value]||[],hit=null;for(var i=0;i<list.length;i++)if(v>=list[i][0]&&v<=list[i][1])hit=list[i];
o.textContent=!v?"":hit?("Charge: "+(hit[2]===0?"free":cur+" "+f(hit[2]))+(k.value==="withdraw"||k.value==="atm"?" · you keep "+cur+" "+f(v-hit[2]):" · total "+cur+" "+f(v+hit[2]))):"Outside the published bands ("+cur+" "+f(list.length?list[0][0]:0)+" to "+f(list.length?list[list.length-1][1]:0)+").";}
a.addEventListener("input",run);k.addEventListener("change",run);run();})();</script>
${after ? `<h2>What your family keeps after cashing out, today</h2>
<div class="table-wrap"><table class="rates-table"><caption>Best service paying to mobile money in ${esc(r.name)}, minus the agent withdrawal charge</caption><thead><tr><th scope="col">From</th><th scope="col">You send</th><th scope="col">Arrives in ${esc(w.name)}</th><th scope="col">Withdrawal charge</th><th scope="col">Cash in hand${(w.bands.withdrawTax || []).length ? " (before the 0.5% tax)" : ""}</th></tr></thead><tbody>${after}</tbody></table></div>
<p class="muted">Checked ${esc(dateLong)}. Receiving from abroad ${w.receivingFree ? "is free" : "may carry a charge"}; the withdrawal charge is ${esc(w.operator)}'s published agent tariff.</p>` : ""}
${tax}
${limText ? `<h2>Limits</h2><p>${esc(limText)}. A large transfer, such as a builder's payment, may need to go to a bank.</p>` : ""}
<h2>Full tariff</h2>${tables}
<h2>Questions</h2>${faqBlock(faqs)}
<p><a href="${link(prefix, hubPath(r))}">Compare what arrives in ${esc(r.name)} today</a></p>`) });
  }

  // ---------- 7. Bank codes ----------
  for (const [rid, d] of Object.entries(G.banks.countries)) {
    const r = receiverById[rid]; if (!r) continue;
    const rel = `bank-codes/${rid}/`, prefix = "../../";
    const trail = [[config.siteName, ""], ["Bank codes", "bank-codes/"], [r.name, rel]];
    const label = rid === "nigeria" ? "Bank code (3-digit)" : rid === "kenya" ? "Bank code (2-digit)" : "Sort code prefix";
    const rowsHtml = d.banks.map((b) => `<tr><th scope="row">${esc(b.name)}</th><td>${b.code ? `<code>${esc(b.code)}</code>` : '<span class="muted">Ask the bank</span>'}</td><td>${b.swift ? `<code>${esc(b.swift)}</code> <a href="${esc(b.swiftSource)}" target="_blank" rel="nofollow noopener" aria-label="Source for ${esc(b.name)} SWIFT code">source</a>` : '<span class="muted">Not confirmed: ask the recipient</span>'}</td></tr>`).join("");
    const nSwift = d.banks.filter((b) => b.swift).length;
    const howTo = { nigeria: "Nigerian accounts use a 10-digit NUBAN account number. Most transfer apps only need the bank name and the 10 digits; the 3-digit code is used by some banks and forms.", kenya: "Kenyan bank transfers need the bank code and the 3-digit branch code, often written together as 5 digits (for example 11 + 254 = 11254), plus the account number.", ghana: "Ghana sort codes are 6 digits: the 2-digit bank code, then the area and branch. Ask the recipient for the full sort code of their branch." }[rid] || "";
    const faqs = [
      [`What do I need to send money to a bank in ${r.name}?`, `${howTo} For an international bank-to-bank transfer you also need the SWIFT code. A money transfer app usually only needs the bank name and account number.`],
      [`Where do these codes come from?`, `${d.listSource ? "The bank list comes from the central bank. " : ""}Local codes come from the central bank or bankers' association list, and SWIFT codes from the central bank or each bank's own website. We leave a code out when we couldn't confirm it from an official source.`]
    ];
    put(rel, { prefix,
      title: fitTitle([`${r.name} bank codes and SWIFT codes (${year})`, `${r.name} bank codes (${year})`]) + ` · ${config.siteName}`,
      description: fitDescription([`${d.banks.length} ${r.name} banks with their official bank codes and ${nSwift} confirmed SWIFT codes, from the central bank and the banks' own sites. What you need to send to a bank account.`, `${d.banks.length} ${r.name} banks with their official bank codes and ${nSwift} confirmed SWIFT codes, from the central bank and the banks' own sites.`, `${r.name} bank codes and SWIFT codes from official sources.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>${esc(r.name)} bank codes and SWIFT codes</h1>
<p class="lede"><strong>${esc(howTo)}</strong> Codes are from official sources, checked ${esc(G.banks.checked)}. Always confirm the details with the person you're paying.</p>
<div class="table-wrap"><table class="rates-table"><caption>${esc(r.name)} banks</caption><thead><tr><th scope="col">Bank</th><th scope="col">${esc(label)}</th><th scope="col">SWIFT / BIC</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<p class="muted">${esc(G.banks.notes[rid] || "")}${d.listSource ? ` Bank list: ${ext(d.listSource, "central bank")}.` : ""}${d.codeListSource ? ` Codes: ${ext(d.codeListSource, "code list")}.` : ""}</p>
<h2>Cheaper than a bank transfer</h2>
<p>A bank's international transfer often costs more than a money transfer app paying into the same account. <a href="${link(prefix, hubPath(r))}">Compare what arrives in ${esc(r.name)} today</a>${G.receive.countries[rid] ? ` · <a href="${link(prefix, `guides/receive-money/${rid}/`)}">How to receive money in ${esc(r.name)}</a>` : ""}</p>
<h2>Questions</h2>${faqBlock(faqs)}`) });
  }
  put("bank-codes/", { prefix: "../", title: `Bank codes and SWIFT codes for Nigeria, Kenya and Ghana · ${config.siteName}`,
    description: "Official bank codes and confirmed SWIFT codes for banks in Nigeria, Kenya and Ghana, for sending money to a bank account.",
    jsonld: [crumbs([[config.siteName, ""], ["Bank codes", "bank-codes/"]])],
    body: article("../", [[config.siteName, ""], ["Bank codes", "bank-codes/"]], `<h1>Bank codes and SWIFT codes</h1><p class="lede">A SWIFT code (also called a BIC) tells an international transfer which bank to pay. Many services ask for it when you send to a bank account.</p><p>Each country page lists only codes confirmed by the central bank or by the bank's own website. Where we could not confirm a code, the page says "Not confirmed". Check it with the bank before you send.</p><h2>Before you send to a bank account</h2><ul><li>Use the code for the bank's head office unless the bank gives you a branch code.</li><li>A wrong code or account name can delay the money or send it back, sometimes less charges.</li><li>Mobile money and cash pickup do not need a SWIFT code.</li></ul><h2>Pick the country</h2><ul class="route-links">${Object.keys(G.banks.countries).filter((x) => receiverById[x]).map((x) => `<li><a href="${link("../", `bank-codes/${x}/`)}">${esc(receiverById[x].name)}</a></li>`).join("")}</ul>`) });

  // ---------- 9. Printable cost list (BOQ template) ----------
  const rates = midmarket.rates || {};
  const csvCell = (v) => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  for (const id of HOUSE_SIZE_COUNTRIES) {
    const co = buildCosts.countries[id]; if (!co) continue;
    const est = BC.estimate(buildCosts, id, 110, 1, rates); if (!est) continue;
    const rel = `downloads/house-cost-list/${id}/`, prefix = "../../../";
    const trail = [[config.siteName, ""], ["Downloads", "downloads/building-from-abroad-checklist/"], [`${co.name} house cost list`, rel]];
    const tag = (l) => l.allIn ? "All-in rate" : l.quoted ? "Listed price" : "Guide";
    const lines = est.lines.filter((l) => l.unitPrice > 0);
    const csv = ["Group,Item,Unit,SendFair listed price (" + est.currency + "),Price type,Quantity from your drawings,Builder's price,Builder's total,Notes", ...lines.map((l) => [l.group, l.label, l.unitName, Math.round(l.unitPrice * 100) / 100, tag(l), "", "", "", ""].map(csvCell).join(","))].join("\n");
    write(`downloads/house-cost-list/${id}.csv`, "﻿" + csv + "\n");
    const rowsHtml = lines.map((l) => `<tr><td>${esc(l.group)}</td><th scope="row">${esc(l.label)}</th><td>${esc(l.unitName)}</td><td>${esc(money(l.unitPrice, est.currency, 0))}</td><td>${esc(tag(l))}</td><td class="blank"></td><td class="blank"></td></tr>`).join("");
    put(rel, { prefix,
      title: fitTitle([`Free house building cost list for ${co.name} (printable)`, `House cost list for ${co.name}`]) + ` · ${config.siteName}`,
      description: fitDescription([`A free printable and spreadsheet list of ${lines.length} building items with ${co.name} listed prices, and blank columns for your builder's quantities and prices. Spot an overpriced line.`, `A free printable and spreadsheet list of ${lines.length} building items with ${co.name} prices, and blank columns to compare your builder's quote line by line.`, `Free ${co.name} building cost list to compare with your builder's quote.`]),
      jsonld: [crumbs(trail)],
      body: article(prefix, trail, `<h1>House building cost list for ${esc(co.name)}</h1>
<p class="lede"><strong>Give this list to your builder and ask them to fill in their quantities and prices.</strong> Then compare each line with the listed price. ${lines.length} items, prices updated ${esc(new Date(buildCosts.updated + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))}. Quantities are left blank on purpose: they come from your drawings, not from us.</p>
<p><a class="btn" href="${link(prefix, `downloads/house-cost-list/${id}.csv`)}" download>Download the spreadsheet (CSV)</a> <button type="button" class="btn btn-ghost" onclick="window.print()">Print this list</button></p>
<div class="table-wrap"><table class="rates-table cost-list"><thead><tr><th scope="col">Group</th><th scope="col">Item</th><th scope="col">Unit</th><th scope="col">Listed price</th><th scope="col">Type</th><th scope="col">Builder's quantity</th><th scope="col">Builder's price</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<p class="muted">"Listed price" is a published retail price; "All-in rate" already includes labour; "Guide" is a planning figure. Don't add labour on top of an all-in rate. Sources for each price are on the <a href="${link(prefix, `cost-to-build/${id}/`)}">${esc(co.name)} calculator</a>.</p>
<p><a href="${link(prefix, "downloads/building-from-abroad-checklist/")}">Free checklist: building from abroad</a> · <a href="${link(prefix, "cost-to-build/stage-payments/")}">Stage-payment planner</a></p>
<style>.cost-list td.blank{min-width:7em;border-bottom:1px solid currentColor}@media print{header,footer,.crumbs,.btn,.seasonal,.wa-strip{display:none!important}}</style>`) });
  }

  // ---------- 10. Diaspora mortgages ----------
  const mCountries = [...new Set(G.mortgages.products.map((p) => p.country))].filter((x) => receiverById[x]);
  for (const rid of mCountries) {
    const r = receiverById[rid], list = G.mortgages.products.filter((p) => p.country === rid);
    const rel = `guides/diaspora-mortgages/${rid}/`, prefix = "../../../";
    const trail = [[config.siteName, ""], ["Guides", "guides/"], ["Diaspora mortgages", "guides/diaspora-mortgages/"], [r.name, rel]];
    const rowsHtml = list.map((p) => `<tr><th scope="row">${ext(p.url, `${p.bank}: ${p.product}`)}</th><td>${esc(p.maxLoanOrLtv || "Not stated")}</td><td>${esc(p.maxTerm || "Not stated")}</td><td>${esc(p.rate ? `${p.rate}${p.rateType && !/not stated/i.test(p.rateType) ? ` (${p.rateType})` : ""}` : "Not published")}</td><td>${esc(p.currency || "Not stated")}</td><td>${esc([].concat(p.purpose || []).map((x) => ({ buy: "Buying", build: "Building", land: "Land" }[x] || x)).join(", "))}</td></tr>`).join("");
    const withRate = list.filter((p) => p.rate);
    const faqs = [
      [`Can I get a mortgage in ${r.name} while living abroad?`, `Yes. ${list.length} lender products for people living abroad are listed here, from ${joinList([...new Set(list.map((p) => p.bank))])}. Each needs proof of income abroad and ID; check the lender's page.`],
      [`What interest rate do diaspora mortgages charge?`, withRate.length ? `Few lenders publish one. Published rates: ${withRate.map((p) => `${p.bank} ${p.product}, ${p.rate}`).join("; ")}. Others quote on application.` : "Most lenders don't publish a rate; they quote on application."],
      [`Can a mortgage pay for building, not just buying?`, `Some products fund construction in stages; others only buy finished homes. Check the "What it pays for" column and the lender's terms.`]
    ];
    put(rel, { prefix,
      title: fitTitle([`Diaspora mortgages in ${r.name} compared (${year})`, `${r.name} diaspora mortgages (${year})`]) + ` · ${config.siteName}`,
      description: fitDescription([`${list.length} home loans for ${({ kenya: "Kenyans", nigeria: "Nigerians", ghana: "Ghanaians" })[rid] || `people from ${r.name}`} living abroad compared: loan size, term, published rates and currencies, from each lender's own page.`, `${r.name} diaspora mortgages compared from lenders' own pages.`]),
      jsonld: [faqLd(faqs), crumbs(trail)],
      body: article(prefix, trail, `<h1>Diaspora mortgages in ${esc(r.name)}</h1>
<p class="lede"><strong>${list.length} home-loan products for people living abroad</strong>, from each lender's own website, checked ${esc(G.mortgages.checked)}. ${withRate.length * 2 > list.length ? "Published rates are a starting point" : "Most lenders don't publish a rate"}: ask for a written quote and compare the total cost.</p>
<div class="table-wrap"><table class="rates-table"><thead><tr><th scope="col">Lender and product</th><th scope="col">Loan size or financing</th><th scope="col">Longest term</th><th scope="col">Rate</th><th scope="col">Currency</th><th scope="col">What it pays for</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<h2>Before you apply</h2>
<ul><li>Ask for the total cost over the whole term, including fees, insurance and the legal and valuation costs.</li><li>A foreign-currency loan can be cheaper on paper but you carry the exchange-rate risk if your income is in another currency.</li><li>For a self-build, check how the bank pays the builder: in stages against a valuer's inspection is safer.</li></ul>
<p><a class="btn" href="${link(prefix, `cost-to-build/${rid}/`)}">Price the house first</a>${HOUSE_SIZE_COUNTRIES.includes(rid) ? ` <a class="btn btn-ghost" href="${link(prefix, `cost-to-build/${rid}/3-bedroom/`)}">3-bedroom cost</a>` : ""}</p>
<h2>Questions</h2>${faqBlock(faqs)}
<p class="muted">Not financial advice. Terms change; the lender's own page and written offer are what count.</p>`) });
  }
  put("guides/diaspora-mortgages/", { prefix: "../../", title: `Diaspora mortgages: Kenya, Nigeria, Ghana compared · ${config.siteName}`,
    description: "Home loans for Africans abroad who want to buy or build in Kenya, Nigeria or Ghana, compared on rates, terms and currency from each lender's own page.",
    jsonld: [crumbs([[config.siteName, ""], ["Guides", "guides/"], ["Diaspora mortgages", "guides/diaspora-mortgages/"]])],
    body: article("../../", [[config.siteName, ""], ["Guides", "guides/"], ["Diaspora mortgages", "guides/diaspora-mortgages/"]], `<h1>Diaspora mortgages</h1><p class="lede">Home loans for people living abroad, compared country by country from each lender's own page.</p><h2>What to compare</h2><ul><li><strong>The interest rate and whether it is fixed or variable.</strong> Many loans back home are variable, so the instalment can rise.</li><li><strong>The loan currency.</strong> A loan in local currency is cheaper to repay when that currency falls against the one you earn in, and dearer when it rises. A loan in dollars, pounds or euros removes that risk but is offered by fewer lenders.</li><li><strong>The deposit and the longest term.</strong> Lenders usually ask for a share of the price up front.</li><li><strong>What they need from abroad</strong>: proof of income, residence, bank statements and often a local representative.</li><li><strong>All the fees</strong>: arrangement, valuation, legal and insurance costs, not only the rate.</li></ul><p>Figures come from each lender's own published page and can change. This is general information, not financial advice; ask the lender for a written offer.</p><h2>Pick the country</h2><ul class="route-links">${mCountries.map((x) => `<li><a href="${link("../../", `guides/diaspora-mortgages/${x}/`)}">${esc(receiverById[x].name)}</a></li>`).join("")}</ul>`) });

  // ---------- Tools hub ----------
  // Grouped by job (lean pass, 25 Dec 2026): one short list per topic instead of one long wall of links.
  const hubGroups = [
    ["Sending money", "Charges calculators, codes and the best apps for each country", [
      ...G.wallets.wallets.filter((w) => receiverById[w.country]).map((w) => [`${w.name} charges calculator`, `tools/${w.id}-charges/`]),
      ["Bank codes and SWIFT codes", "bank-codes/"],
      ["How to receive money from abroad", "guides/receive-money/"],
      ...corridors.receivers.filter((r) => made.includes(`best-apps-to-send-money-to/${r.id}/`)).slice(0, 6).map((r) => [`Best apps to send money to ${r.name}`, `best-apps-to-send-money-to/${r.id}/`])
    ]],
    ["Building a house", "House costs by size, printable cost lists and home loans", [
      ...HOUSE_SIZE_COUNTRIES.filter((id) => buildCosts.countries[id]).map((id) => [`Cost to build a 3-bedroom house in ${buildCosts.countries[id].name}`, `cost-to-build/${id}/3-bedroom/`]),
      ...HOUSE_SIZE_COUNTRIES.filter((id) => made.includes(`downloads/house-cost-list/${id}/`)).map((id) => [`Printable house cost list: ${buildCosts.countries[id].name}`, `downloads/house-cost-list/${id}/`]),
      ["Diaspora mortgages", "guides/diaspora-mortgages/"]
    ]],
    ["In Kiswahili", "", SW_RECEIVERS.filter((x) => made.includes(`sw/tuma-pesa/${x}/`)).map((x) => [`Tuma pesa ${receiverById[x].name}`, `sw/tuma-pesa/${x}/`])]
  ].filter(([, , list]) => list.length);
  put("tools/", { prefix: "../", title: `Free tools for sending money and building back home · ${config.siteName}`,
    description: "Mobile money charges calculators, bank and SWIFT codes, best apps, house costs by size, a printable cost list and diaspora mortgages.",
    jsonld: [crumbs([[config.siteName, ""], ["Tools", "tools/"]])],
    body: article("../", [[config.siteName, ""], ["Tools", "tools/"]], `<h1>Free tools and guides</h1><p class="lede">Everything beyond the daily comparison, in one place.</p>${hubGroups.map(([h, sub, list]) => `<h2>${esc(h)}</h2>${sub ? `<p>${esc(sub)}.</p>` : ""}<ul class="tool-list">${list.map(([t, rel]) => `<li><a href="${link("../", rel)}">${esc(t)}</a></li>`).join("")}</ul>`).join("")}`) });
  return made;
}
