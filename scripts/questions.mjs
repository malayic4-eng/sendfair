// Question pages built from real data. A question is only rendered when its status is "live" and the
// data it needs exists at build time; otherwise the caller skips it. Every figure comes from the same
// ranking (src/rank.js) and house receipt (src/build-cost.js) as the rest of the site.
import fs from "node:fs";
import R from "../src/rank.js";
import BC from "../src/build-cost.js";

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (s) => String(s).replace(/\u00a0/g, " ");
const money = (v, cur) => plain(R.money(v, cur));
const link = (prefix, p) => (prefix + p) || "/";
function dateLong(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
const faqLd = (faqs) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });

function crumbNav(prefix, items) {
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map(([name, rel], i) => i === items.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${link(prefix, rel)}">${esc(name)}</a></li>`).join("")}</ol></nav>`;
}
function crumbs(items, site) {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, rel], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${site}/${rel}` })) };
}

export function validateQuestions(list) {
  if (!Array.isArray(list) || !list.length) throw new Error("data/questions.json: expected a non-empty list");
  const seen = new Set();
  for (const [i, q] of list.entries()) {
    const where = `data/questions.json[${i}]`;
    if (!q || typeof q !== "object") throw new Error(`${where}: not an object`);
    if (!/^[a-z0-9-]+$/.test(String(q.slug || ""))) throw new Error(`${where}: slug must be lower-case letters, digits and hyphens`);
    if (seen.has(q.slug)) throw new Error(`${where}: duplicate slug ${q.slug}`);
    seen.add(q.slug);
    if (!String(q.question || "").trim()) throw new Error(`${where}: question is empty`);
    if (!["send", "build"].includes(q.topic)) throw new Error(`${where}: topic must be send or build`);
    if (!["draft", "live"].includes(q.status)) throw new Error(`${where}: status must be draft or live`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(q.lastReviewed || "")) || !Number.isFinite(Date.parse(q.lastReviewed))) throw new Error(`${where}: lastReviewed must be YYYY-MM-DD`);
    if (!String(q.country || "").trim()) throw new Error(`${where}: country is required`);
    if (q.topic === "send" && !String(q.sender || "").trim()) throw new Error(`${where}: sender is required for a send question`);
  }
  return list;
}

export function loadQuestions(file = "data/questions.json") {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const list = Array.isArray(raw) ? raw : (raw && raw.questions) || [];
  return validateQuestions(list);
}

function contextFor(s, r, amount, deps) {
  const key = `${s.id}-${r.id}`;
  const mid = R.midRate(deps.midmarket, s.currency, r.currency);
  const rows = R.rank({
    list: (deps.quotes.quotes || {})[key] || [],
    ...R.routeOpts(deps.corridors, deps.feedFile || { routes: deps.feed || {} }, key),
    providers: deps.providers,
    amount,
    payout: "all",
    mid: mid || null,
    now: deps.now,
    staleH: (deps.config && deps.config.staleAfterHours) || 36,
    hideH: (deps.config && deps.config.hideAfterHours) || 72
  });
  return { s, r, key, mid, rows };
}

// Returns the direct answer and the figures it used, or null when the data is missing.
export function questionAnswer(q, deps) {
  if (!q || !deps) return null;
  if (q.topic === "send") {
    const s = (deps.corridors.senders || []).find((x) => x.id === q.sender);
    const r = (deps.corridors.receivers || []).find((x) => x.id === q.country);
    if (!s || !r) return null;
    const amount = (deps.config.defaultAmounts || {})[s.currency];
    if (!(amount > 0)) return null;
    const ctx = contextFor(s, r, amount, deps);
    const top = ctx.rows.find((x) => !x.stale);
    if (!top) return null;
    const checkedAt = deps.quotes.updatedAt || new Date(deps.now).toISOString();
    const direct = `The service that delivers the most from ${s.short} to ${r.name} today is ${top.p.name}: ${s.currency} ${Number(amount).toLocaleString("en")} arrives as ${money(top.gets, r.currency)} after fees and the exchange-rate margin, with rates checked ${dateLong(checkedAt)}.`;
    return {
      type: "send",
      direct,
      figures: { provider: top.p.name, amount, gets: +top.gets.toFixed(2), currency: r.currency, sendCurrency: s.currency, checkedAt },
      s, r, ctx
    };
  }
  if (q.topic === "build") {
    const c = (deps.buildCosts.countries || {})[q.country];
    if (!c) return null;
    const house = (deps.buildCosts.houses || []).find((h) => h.id === "3") || (deps.buildCosts.houses || [])[2];
    if (!house) return null;
    const est = BC.estimate(deps.buildCosts, q.country, house.m2, 1, (deps.midmarket && deps.midmarket.rates) || {}, {}, { finish: "standard" });
    if (!est || !(est.total > 0)) return null;
    const checkedAt = deps.buildCosts.updated;
    const slug = String(q.slug || ""), question = String(q.question || "");
    if (/cement/i.test(slug) || /cement/i.test(question)) {
      const line = (est.lines || []).find((l) => /cement/i.test(l.label));
      if (!line || !(line.qty > 0)) return null;
      const direct = `A 3-bedroom house of about ${house.m2} m² in ${c.name} needs about ${Math.round(line.qty)} bags of 50 kg cement, costing about ${money(line.cost, est.currency)} at the prices updated ${dateLong(checkedAt)}.`;
      return {
        type: "build-cement",
        direct,
        figures: { qty: Math.round(line.qty), cost: +line.cost.toFixed(2), total: +est.total.toFixed(2), currency: est.currency, checkedAt },
        country: c, est
      };
    }
    if (q.budget > 0) {
      // "Can R100,000 build a house?": the largest standard house whose receipt fits the budget.
      const rates = (deps.midmarket && deps.midmarket.rates) || {};
      const sizes = (deps.buildCosts.houses || []).map((h) => ({ h, e: BC.estimate(deps.buildCosts, q.country, h.m2, 1, rates, {}, { finish: "economy" }) })).filter((x) => x.e && x.e.total > 0);
      if (!sizes.length) return null;
      const fits = sizes.filter((x) => x.e.total <= q.budget).pop();
      const small = sizes[0];
      const b = money(q.budget, est.currency);
      const direct = fits
        ? `Yes, for a small house: ${b} covers about a ${fits.h.name} house of ${fits.h.m2} m² in ${c.name} in the economy finish (about ${money(fits.e.total, est.currency)} for materials and trade days at prices updated ${dateLong(checkedAt)}). Land, the contractor's fee and a contingency are extra.`
        : `Not for a whole house on our figures. The smallest house in our receipt, a ${small.h.name} house of ${small.h.m2} m² in ${c.name}, comes to about ${money(small.e.total, est.currency)} in the economy finish for materials and trade days, at prices updated ${dateLong(checkedAt)}. ${b} can pay for a stage, such as the foundation or the walls, rather than the whole build.`;
      return { type: "build-budget", direct, figures: { budget: q.budget, smallest: +small.e.total.toFixed(2), fits: fits ? fits.h.id : null, currency: est.currency, checkedAt }, country: c, est };
    }
    if (/quote/i.test(slug) || /quote/i.test(question)) {
      const direct = `A useful benchmark is our standard receipt for a 3-bedroom house in ${c.name}: about ${money(est.total, est.currency)} for materials and trade days at prices updated ${dateLong(checkedAt)}. If your quote is much higher, ask your builder to itemise it: it may include land, their fee or work our receipt leaves out, or some prices may be high.`;
      return { type: "build-quote", direct, figures: { total: +est.total.toFixed(2), currency: est.currency, checkedAt }, country: c, est };
    }
    const direct = `A 3-bedroom house of about ${house.m2} m² in ${c.name} comes to about ${money(est.total, est.currency)} in the standard finish, at prices updated ${dateLong(checkedAt)}. That is materials and trade days; land and the contractor's fee are not included.`;
    return { type: "build", direct, figures: { total: +est.total.toFixed(2), currency: est.currency, checkedAt }, country: c, est };
  }
  return null;
}

// Live questions that are closest to the current page: same country, then same sender, then topic.
export function relatedQuestions(all, q, limit = 4) {
  const live = (all || []).filter((x) => x.status === "live" && x.slug !== q.slug);
  const score = (x) => (x.country === q.country ? 2 : 0) + (x.sender && x.sender === q.sender ? 2 : 0) + (x.topic === q.topic ? 1 : 0);
  return live
    .map((x) => ({ x, s: score(x) }))
    .sort((a, b) => b.s - a.s || String(a.x.slug).localeCompare(String(b.x.slug)))
    .slice(0, limit)
    .map((v) => v.x);
}

const HOW = {
  send: "We record the rate and fee each service quotes on the route, apply the amount you send, and rank by the amount that actually arrives. Quotes are checked through the day; stale quotes are excluded, and no service pays for a better position.",
  build: "The receipt uses standard quantities for the house and the local prices we checked for cement, steel, blocks, roof, finishes, trade days and the published permit fee. It leaves out land, the contractor's fee and a contingency. The total is for a 3-bedroom house of about 110 m².",
  "build-cement": "The cement line in the standard receipt is the quantity for a 3-bedroom house of about 110 m²: concrete, block mortar, plaster and floor screed. It is a planning figure, not a shop order.",
  "build-budget": "We price each standard house size in the economy finish (cheaper tiles, paint, doors, windows and fittings; the same structure) and take the largest one the budget covers. Land, the contractor's fee and a contingency sit outside the receipt.",
  "build-quote": "We compare the quote with the itemised standard receipt for a 3-bedroom house in the country. The receipt covers materials and trade days; land, the contractor's fee and a contingency sit outside it."
};

// More context under the direct answer, from the same figures: the leading services on a send
// question, the biggest receipt lines on a build question, and what to check before paying.
function sendDetail(ans) {
  const { s, r, ctx } = ans;
  const amount = ans.figures.amount;
  const fresh = ctx.rows.filter((x) => !x.stale && x.gets > 0).slice(0, 5);
  if (!fresh.length) return "";
  const ideal = ctx.mid ? amount * ctx.mid : 0;
  const pct = (x) => x.cost != null ? `${Math.max(0, x.cost * 100).toFixed(1)}%` : ideal > 0 ? `${Math.max(0, ((ideal - x.gets) / ideal) * 100).toFixed(1)}%` : "–";
  const best = fresh[0], last = fresh[fresh.length - 1];
  const gap = best.gets - last.gets;
  const rows = fresh.map((x, i) => `<tr><th scope="row">${i + 1}. ${esc(x.p.name)}</th><td class="num">${esc(money(x.gets, r.currency))}</td><td class="num">${pct(x)}</td></tr>`).join("");
  const sameCur = s.currency === r.currency;
  return `<h2>The leading services today</h2>
<p>For ${esc(s.currency)} ${Number(amount).toLocaleString("en")} sent from ${esc(s.short)} to ${esc(r.name)}, these services delivered the most on today's check. The cost column is the gap between what arrives and ${sameCur ? "the full amount sent" : "a fee-free conversion at the mid-market rate"}, so it includes the fee and the exchange-rate margin.</p>
<div class="table-wrap"><table><thead><tr><th scope="col">Service</th><th scope="col">Arrives</th><th scope="col">Total cost</th></tr></thead><tbody>${rows}</tbody></table></div>
${fresh.length > 1 && gap > 0 ? `<p>The best of these delivers ${esc(money(gap, r.currency))} more than the ${["", "", "second", "third", "fourth", "fifth"][fresh.length]} on the same amount. On a regular monthly transfer, that difference adds up over a year.</p>` : ""}
<h2>Before you send to ${esc(r.name)}</h2>
<ul><li><strong>Use your own amount.</strong> Fees are often tiered, so the order can change for a larger or smaller sum. The comparison page re-ranks for any amount.</li><li><strong>Match the payout.</strong> Bank deposit, mobile money and cash pickup can carry different prices. Pick the one the recipient will use.</li><li><strong>Confirm on the provider's screen.</strong> Rates move during the day, and the provider's final screen is the price you pay.</li><li><strong>Check the details twice.</strong> The recipient's name must match their ID or account, and a wrong account or phone number is the most common cause of delay.</li></ul>`;
}

function buildDetail(ans, prefix) {
  const est = ans.est;
  if (!est || !Array.isArray(est.lines)) return "";
  const lines = est.lines.filter((l) => l.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 8);
  if (!lines.length) return "";
  const share = lines.reduce((t, l) => t + l.cost, 0) / est.total * 100;
  const qty = (l) => String(l.qtyLabel || "").split(" · ")[0].split(", for ")[0].split(". ")[0];
  const rows = lines.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td>${esc(qty(l))}</td><td class="num">${esc(money(l.cost, est.currency))}</td><td>${l.quoted ? "Listed price" : "Guide"}</td></tr>`).join("");
  return `<h2>Where the money goes</h2>
<p>These are the largest lines in our standard-finish receipt for a 3-bedroom house of about 110 m² in ${esc(ans.country.name)}. Together they make up about ${Math.round(share)}% of the total, so they are the lines to check first against a builder's quote. "Listed price" means a published local price; "Guide" means a figure scaled or assumed and marked as such.</p>
<div class="table-wrap"><table><thead><tr><th scope="col">Line</th><th scope="col">Quantity</th><th scope="col">Cost</th><th scope="col">Source</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2>Not in this figure</h2>
<ul><li>The land, and the legal costs of buying it.</li><li>The contractor's overhead and profit, and a contingency for price rises and surprises.</li><li>Professional fees for an architect or engineer, a soil test and any extra foundation work it calls for.</li><li>Water and power connections, appliances, solar, security and landscaping.</li></ul>
<p>The receipt is a planning figure, not a structural design: get drawings and an engineer before you build. The <a href="${link(prefix, "guides/build-a-house/what-the-total-includes/")}">guide to what the total includes</a> explains each part.</p>`;
}

export function questionPage(q, deps) {
  if (!q || q.status !== "live") return null;
  const ans = questionAnswer(q, deps);
  if (!ans) return null;
  const prefix = "../../";
  const rel = `questions/${q.slug}/`;
  const trail = [["SendFair", ""], ["Questions", "questions/"], [q.question, rel]];
  const related = relatedQuestions(deps.questions || [], q, 4);
  const ctas = ans.type === "send"
    ? [
        { target: "route", label: `Compare every service from ${ans.s.label} to ${ans.r.name}`, href: link(prefix, `send-money/${ans.s.id}-to-${ans.r.id}/`) },
        // No rate page when both sides use the same currency (for example USD to Zimbabwe).
        ...(ans.s.currency !== ans.r.currency ? [{ target: "rates", label: `${ans.s.currency} to ${ans.r.currency} rate and history`, href: link(prefix, `rates/${ans.s.currency.toLowerCase()}-to-${ans.r.currency.toLowerCase()}/`) }] : []),
        { target: "calculator", label: `Cost to build in ${ans.r.name}`, href: link(prefix, `cost-to-build/${ans.r.id}/`) }
      ]
    : [
        { target: "calculator", label: `Open the ${ans.country.name} house calculator`, href: link(prefix, `cost-to-build/${q.country}/`) },
        // Only while Quote Check takes quotes (deps.qcOpen false = closed).
        ...(deps.qcOpen === false ? [] : [{ target: "quote-check", label: "Check a builder's quote", href: link(prefix, "quote-check/") }])
      ];
  const extra = ans.type === "send" ? sendDetail(ans) : buildDetail(ans, prefix);
  const ctaHtml = ctas.map((c, i) => `<a class="btn${i ? " btn-ghost" : ""}" href="${c.href}" data-qcta="${c.target}">${esc(c.label)}</a>`).join(" ");
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>${esc(q.question)}</h1>
<p class="lede">${esc(ans.direct)}</p>
<h2>How we worked this out</h2>
<p>${esc(HOW[ans.type] || HOW.send)}</p>
${extra}
<p class="q-cta">${ctaHtml}</p>
${related.length ? `<h2>People also ask</h2><ul class="route-links">${related.map((x) => `<li><a href="${link(prefix, `questions/${x.slug}/`)}">${esc(x.question)}</a></li>`).join("")}</ul>` : ""}
</div></div></section>
<script>window.addEventListener("load",function(){if(window.SF&&SF.track)SF.track("question_view",{slug:${JSON.stringify(q.slug)}});});</script>
<script>(function(){var s=${JSON.stringify(q.slug)};document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("[data-qcta]");if(!a)return;if(window.SF&&SF.track)SF.track("question_cta_click",{slug:s,target:a.getAttribute("data-qcta")});});})();</script>`;
  return {
    canonical: rel, prefix, title: `${q.question} | ${deps.config.siteName}`, description: ans.direct,
    jsonld: [faqLd([[q.question, ans.direct]]), crumbs(trail, deps.site)], body,
    figures: ans.figures, type: ans.type, related: related.map((x) => x.slug)
  };
}

export function questionsIndex(all, deps) {
  const live = (all || []).filter((q) => q.status === "live");
  const prefix = "../";
  const trail = [["SendFair", ""], ["Questions", "questions/"]];
  const groups = [["send", "Sending money"], ["build", "Building a home"]]
    .map(([topic, title]) => ({ title, items: live.filter((q) => q.topic === topic) }))
    .filter((g) => g.items.length);
  const body = `<section class="block page"><div class="wrap"><div class="prose wide">
${crumbNav(prefix, trail)}
<h1>Questions people ask about sending money and building back home</h1>
${live.length
  ? `<p class="lede">Short, data-backed answers to the questions we see most in diaspora groups. Each answer uses the rates and prices we checked on the day.</p>${groups.map((g) => `<h2>${esc(g.title)}</h2><ul class="route-links">${g.items.map((q) => `<li><a href="${link(prefix, `questions/${q.slug}/`)}">${esc(q.question)}</a></li>`).join("")}</ul>`).join("")}`
  : `<p class="lede">We are checking the first answers. Draft questions are in the queue; each one goes live only when we can verify its figures.</p>`}
</div></div></section>`;
  return {
    canonical: "questions/", prefix, title: `Questions about sending money and building back home | ${deps.config.siteName}`,
    description: "Short answers to the questions diaspora families ask about sending money home and building back home, with the figures we checked.",
    jsonld: [crumbs(trail, deps.site)], body, noindex: live.length === 0, liveCount: live.length
  };
}
