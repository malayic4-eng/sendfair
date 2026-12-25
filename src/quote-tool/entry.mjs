/* Free quote checker (/cost-to-build/check-your-quote/). The visitor types or pastes the lines of a
   builder's quote; the same engine as Quote Check (src/quote-check/) compares each line with the
   prices in the house calculator. Everything runs in the browser: nothing typed is sent anywhere.
   Bundled into src/quote-tool.js by scripts/bundle-quote-tool.mjs. */
import { mergeConfig, money } from "../quote-check/config.mjs";
import { validateExtraction } from "../quote-check/validate.mjs";
import { analyseQuote } from "../quote-check/analysis.mjs";

(function () {
  "use strict";
  var form = document.getElementById("qt-form");
  if (!form) return;
  var root = form.getAttribute("data-root") || "/";
  var rowsEl = document.getElementById("qt-rows");
  var out = document.getElementById("qt-result");
  var msg = document.getElementById("qt-msg");
  var country = document.getElementById("qt-country");
  var currency = document.getElementById("qt-currency");
  var S = null;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function get(p) { return fetch(root + p, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(p); return r.json(); }); }
  function load() {
    if (S) return Promise.resolve(S);
    return Promise.all([get("data/build-costs.json"), get("data/midmarket.json"), get("data/quote-check/synonyms.json"), get("data/quote-check/config.json").catch(function () { return {}; })])
      .then(function (a) { S = { data: a[0], mid: a[1], syn: a[2], config: mergeConfig(a[3]) }; return S; });
  }
  function num(v) { var s = String(v == null ? "" : v).replace(/[,\s]/g, "").replace(/^[^\d.-]+/, ""); if (s === "") return null; var n = Number(s); return isFinite(n) ? n : null; }
  function pct(p) { return (p > 0 ? "+" : "") + (p * 100).toFixed(0) + "%"; }

  var n = 0;
  function addRow(v) {
    v = v || {};
    n++;
    var tr = document.createElement("div");
    tr.className = "qt-row";
    tr.innerHTML =
      '<label class="qt-desc"><span>Item</span><input type="text" name="d" maxlength="120" placeholder="e.g. Cement 50kg" value="' + esc(v.d || "") + '"></label>' +
      '<label class="qt-qty"><span>Quantity</span><input type="text" inputmode="decimal" name="q" placeholder="650" value="' + esc(v.q == null ? "" : v.q) + '"></label>' +
      '<label class="qt-unit"><span>Unit</span><input type="text" name="u" list="qt-units" maxlength="20" placeholder="bags" value="' + esc(v.u || "") + '"></label>' +
      '<label class="qt-price"><span>Price each</span><input type="text" inputmode="decimal" name="p" placeholder="820" value="' + esc(v.p == null ? "" : v.p) + '"></label>' +
      '<button type="button" class="qt-del" aria-label="Remove this line">×</button>';
    rowsEl.appendChild(tr);
    return tr;
  }
  function clearRows() { rowsEl.innerHTML = ""; }
  function readRows() {
    var lines = [];
    [].forEach.call(rowsEl.querySelectorAll(".qt-row"), function (tr) {
      var d = tr.querySelector('[name="d"]').value.trim();
      var q = num(tr.querySelector('[name="q"]').value);
      var u = tr.querySelector('[name="u"]').value.trim();
      var p = num(tr.querySelector('[name="p"]').value);
      if (!d && q == null && p == null) return;
      lines.push({ description: d, quantity: q, unit: u || null, unit_price: p, line_total: q != null && p != null ? Math.round(q * p * 100) / 100 : null, currency: currency.value });
    });
    return lines;
  }

  rowsEl.addEventListener("click", function (e) { var b = e.target.closest(".qt-del"); if (!b) return; b.parentNode.remove(); if (!rowsEl.children.length) addRow(); });
  document.getElementById("qt-add").addEventListener("click", function () { var r = addRow(); r.querySelector("input").focus(); });

  // Paste from a spreadsheet or a message: one line per row, columns item, quantity, unit, price each.
  document.getElementById("qt-paste-go").addEventListener("click", function () {
    var text = document.getElementById("qt-paste").value;
    var got = 0;
    var parsed = text.split(/\r?\n/).map(function (line) {
      var cells = line.indexOf("\t") >= 0 ? line.split("\t") : line.indexOf(";") >= 0 ? line.split(";") : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
      cells = cells.map(function (c) { return c.replace(/^"|"$/g, "").trim(); });
      if (cells.length < 4 || num(cells[1]) == null || num(cells[3]) == null) return null;
      got++;
      return { d: cells[0], q: num(cells[1]), u: cells[2], p: num(cells[3]) };
    }).filter(Boolean);
    if (!got) { msg.textContent = "No lines were read. Put one item per line: item, quantity, unit, price each (from a spreadsheet, or separated by commas)."; return; }
    if (rowsEl.querySelectorAll(".qt-row").length === 1 && !readRows().length) clearRows();
    parsed.slice(0, 200).forEach(addRow);
    msg.textContent = got + " line" + (got === 1 ? "" : "s") + " added. Check them, then press Check my quote.";
  });

  // The Kenya sample quote that the Quote Check tests use (data/quote-check/fixtures/kenya.json).
  document.getElementById("qt-sample").addEventListener("click", function () {
    get("data/quote-check/fixtures/kenya.json").then(function (f) {
      country.value = f.country; syncCurrency();
      document.getElementById("qt-m2").value = f.m2;
      document.getElementById("qt-floors").value = String(f.storeys || 1);
      clearRows();
      f.extraction.line_items.forEach(function (l) { addRow({ d: l.description, q: l.quantity, u: l.unit, p: l.unit_price }); });
      msg.textContent = "A sample Nairobi quote is filled in. Press Check my quote to see the result.";
    }).catch(function () { msg.textContent = "The sample could not be loaded. Try again."; });
  });

  function syncCurrency() {
    var opt = country.options[country.selectedIndex];
    var cur = opt ? opt.getAttribute("data-cur") : "";
    if (!cur) return;
    var has = [].some.call(currency.options, function (o) { return o.value === cur; });
    if (!has) { var o = document.createElement("option"); o.value = cur; o.textContent = cur; currency.insertBefore(o, currency.firstChild); }
    currency.value = cur;
  }
  country.addEventListener("change", syncCurrency);

  function flagClass(k) { return k === "within" ? "qt-ok" : k === "below" ? "qt-low" : k === "above" || k === "well_above" ? "qt-high" : "qt-none"; }

  function render(r) {
    var cur = r.country.currency, s = r.summary;
    var h = '<h2 id="qt-result-h" tabindex="-1">Your result</h2>';
    h += '<div class="qt-verdict ' + flagClass(s.band.key) + '"><p class="qt-band">' + esc(s.band.label) + "</p>";
    if (s.matchedLines) h += "<p>The lines we could check come to <strong>" + esc(money(s.matchedQuoteValue, cur)) + "</strong> on your quote. At the prices in our " + esc(r.country.name) + " list, checked " + esc(r.checkedDateLabel) + ", the same lines come to <strong>" + esc(money(s.estimateMatched, cur)) + "</strong>" + (s.differencePct != null ? " (" + esc(pct(s.differencePct)) + ")" : "") + ".</p>";
    h += "<p>" + esc(s.band.note) + "</p><p class=\"note\">" + esc(s.coverageNote) + (r.fx && r.fx.note ? " " + esc(r.fx.note) : "") + "</p></div>";
    var checked = r.lines.filter(function (l) { return l.checked; });
    if (checked.length) {
      h += "<h3>Line by line</h3><ul class=\"qt-lines\">" + checked.map(function (l) {
        var unit = l.match.ourUnitName || "";
        return '<li class="' + flagClass(l.flag.key) + '"><p class="qt-line-h"><strong>' + esc(l.description) + "</strong> <span class=\"qt-tag\">" + esc(l.flag.label) + (l.diffPct != null ? " " + esc(pct(l.diffPct)) : "") + "</span></p>" +
          "<p>Your quote: " + esc(money(l.quotedUnitLocal, cur)) + " " + esc(unit) + ". Our price: " + esc(money(l.ourPrice, cur)) + " " + esc(unit) + (l.match.isGuide ? " (a guide, not a listed price)" : "") + ".</p>" +
          (l.match.optionName ? '<p class="note">Compared with: ' + esc(l.match.optionName) + (l.match.checkedDate ? ", checked " + esc(l.match.checkedDate) : "") + (l.match.url ? '. <a href="' + esc(l.match.url) + '" target="_blank" rel="noopener nofollow">Source</a>' : "") + (l.match.conversion && l.match.conversion.note ? ". " + esc(l.match.conversion.note) : "") + "</p>" : "") +
          "</li>";
      }).join("") + "</ul>";
    }
    if (r.unmatched && r.unmatched.length) {
      h += "<h3>Not checked</h3><p class=\"note\">" + esc(r.notCheckedNote) + "</p><ul class=\"qt-lines\">" + r.unmatched.map(function (l) {
        return '<li class="qt-none"><p class="qt-line-h"><strong>' + esc(l.description || "Line " + (l.index + 1)) + "</strong></p><p>" + esc((l.match && l.match.reason) || "No matching local price.") + "</p></li>";
      }).join("") + "</ul>";
    }
    if (r.quantityChecks && r.quantityChecks.length) h += "<h3>Quantities to ask about</h3><ul>" + r.quantityChecks.map(function (q) { return "<li>" + esc(q.message) + "</li>"; }).join("") + "</ul>";
    if (r.questions && r.questions.length) h += "<h3>Questions for your builder</h3><ol>" + r.questions.slice(0, 12).map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ol>";
    h += '<p class="note">' + esc(r.disclaimer) + "</p>";
    out.innerHTML = h;
    out.hidden = false;
    var hd = document.getElementById("qt-result-h"); if (hd) hd.focus();
    try { if (window.SF && SF.track) SF.track("quote_tool_check", { country: r.country.id, lines: s.totalLines, checked: s.checkedLines }); } catch (e) {}
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var lines = readRows();
    if (!lines.length) { msg.textContent = "Add at least one line from the quote."; return; }
    var m2 = num(document.getElementById("qt-m2").value);
    if (!(m2 >= 10 && m2 <= 2000)) { msg.textContent = "Enter the floor area in square metres (between 10 and 2,000)."; return; }
    msg.textContent = "Checking…";
    load().then(function (st) {
      var floors = Number(document.getElementById("qt-floors").value) >= 2 ? 2 : 1;
      var v = validateExtraction({ currency: currency.value, quote_total: null, notes: "", line_items: lines }, { currency: currency.value, maxLines: 200 });
      if (!v.ok) { msg.textContent = v.errors.join(" "); return; }
      var a = analyseQuote({ extraction: v.extraction, validation: v, data: st.data, countryId: country.value, town: "", bedrooms: null, storeys: floors, m2: m2, quoteCurrency: currency.value, midmarket: st.mid, synonyms: st.syn, config: st.config, now: new Date().toISOString() });
      if (!a.ok) { msg.textContent = a.error || "The check could not run. Try again."; return; }
      msg.textContent = "";
      render(a.report);
    }).catch(function () { msg.textContent = "The price list could not be loaded. Check your connection and try again."; });
  });

  syncCurrency();
  if (!rowsEl.children.length) { addRow(); addRow(); addRow(); }
})();
