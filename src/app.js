/* SendFair page script: loads the day's data, re-ranks for the visitor's amount, handles sharing and delivery reports. */
(function () {
  "use strict";
  var SF = window.SF || {};
  var R = window.SFRank;
  var cfg = SF.config || {};
  var root = SF.root || "";
  var S = { corridors: null, providers: {}, quotes: {}, coverage: {}, quotesUpdated: null, mid: null, reports: {}, payout: "all", payIn: "all", promo: false, mode: "pay", feed: {} };
  var $ = function (id) { return document.getElementById(id); };

  // Folded sections (<details>): a link to something inside one opens it first, so "#tips" or a
  // footnote link never lands on a closed box. Also runs for a #hash in the address on arrival.
  function openFor(id) {
    var t = id && document.getElementById(id);
    if (!t) return;
    if (t.tagName === "DETAILS") t.open = true;
    for (var d = t.parentElement; d; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true;
    var inner = t.querySelector && t.querySelector(":scope > details");
    if (inner) inner.open = true;
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a) return;
    var h = a.getAttribute("href"), i = h.indexOf("#");
    if (i > 0 && h.slice(0, i) !== location.pathname && h.slice(0, i) !== "") return;
    openFor(decodeURIComponent(h.slice(i + 1)));
  });
  if (location.hash) openFor(decodeURIComponent(location.hash.slice(1)));

  // Exchange-rate pages: simple converter at the mid-market rate.
  var conv = $("sf-conv");
  if (conv) {
    var cin = $("sf-conv-in"), cout = $("sf-conv-mid"), mid = parseFloat(conv.getAttribute("data-mid")), to = conv.getAttribute("data-to");
    var upd = function () { var v = parseFloat(cin.value); cout.textContent = v > 0 ? to + " " + (v * mid).toLocaleString("en", { maximumFractionDigits: v * mid >= 1000 ? 0 : 2, minimumFractionDigits: v * mid >= 1000 ? 0 : 2 }) : "–"; };
    cin.addEventListener("input", upd);
  }

  function consentChoice() {
    try { return JSON.parse(localStorage.getItem("sf-consent") || "null"); } catch (e) { return null; }
  }
  function allowOptional() { return consentChoice() === "all"; }
  // Google Analytics only (not Clarity, ads, Impact or Translate) is on by default for visitors outside
  // the UK, the EEA and Switzerland, where the law asks for opt-in. "Essential only" still turns it off.
  // The country comes from Cloudflare (/cdn-cgi/trace); if it can't be read, we treat the visitor as opt-in.
  var OPT_IN = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB UK CH GG JE IM GI".split(" ");
  var visitorCountry = null, visitorDC = false;
  try { visitorCountry = sessionStorage.getItem("sf-cc"); visitorDC = sessionStorage.getItem("sf-dc") === "1"; } catch (e) {}
  // Owner's own browsers (26 Dec 2026): opening any page with ?sf-count=off marks this browser as the
  // owner's, and from then on it is never counted in Google Analytics (nor Tag Manager or Clarity),
  // whatever network it is on. ?sf-count=on counts it again. The mark stays in this browser only.
  function noCount() { try { return localStorage.getItem("sf-nocount") === "1"; } catch (e) { return false; } }
  (function ownerSwitch() {
    var m = /[?&]sf-count=(on|off)\b/.exec(location.search);
    if (!m) return;
    try {
      if (m[1] === "off") localStorage.setItem("sf-nocount", "1"); else localStorage.removeItem("sf-nocount");
    } catch (e) {}
    try {
      var u = new URL(location.href);
      u.searchParams.delete("sf-count");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) {}
    if (m[1] === "off") stopAnalytics();
    var note = document.createElement("div");
    note.className = "count-note";
    note.setAttribute("role", "status");
    note.textContent = m[1] === "off" ? "This browser is no longer counted in SendFair's visitor numbers." : "This browser is counted in SendFair's visitor numbers again.";
    (document.body || document.documentElement).appendChild(note);
    setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 6000);
  })();
  function analyticsDefaultOn() { return !!visitorCountry && visitorCountry !== "XX" && OPT_IN.indexOf(visitorCountry) < 0; }
  function allowAnalytics() {
    if (visitorDC) return false;
    var c = consentChoice();
    return c === "all" || (c !== "essential" && analyticsDefaultOn());
  }
  function readCountry(done) {
    if (visitorCountry) { done(); return; }
    var settled = false;
    var finish = function (cc) {
      if (settled) return;
      settled = true;
      visitorCountry = cc || "XX";
      // Only a real reading is kept for the visit; a failed one is tried again on the next page.
      if (cc) { try { sessionStorage.setItem("sf-cc", cc); } catch (e) {} }
      done();
    };
    if (!window.fetch) { finish(""); return; }
    var timer = setTimeout(function () { finish(""); }, 3000);
    var trace = function () {
      fetch("/cdn-cgi/trace", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
        clearTimeout(timer);
        var m = /(?:^|\n)loc=([A-Z]{2})/.exec(t || "");
        finish(m ? m[1] : "");
      }).catch(function () { clearTimeout(timer); finish(""); });
    };
    // /api/where (src/datacentre.mjs) gives the country and whether the visitor's network is a data
    // centre (Facebook's link previews, cloud servers, scrapers); those visits are not counted.
    fetch("/api/where", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (w) {
      if (!w || typeof w.cc !== "string") { trace(); return; }
      if (w.dc) { visitorDC = true; try { sessionStorage.setItem("sf-dc", "1"); } catch (e) {} }
      clearTimeout(timer);
      finish(/^[A-Z]{2}$/.test(w.cc) ? w.cc : "");
    }).catch(trace);
  }
  function stopAnalytics() {
    if (cfg.ga4) { try { window["ga-disable-" + cfg.ga4] = true; } catch (e) {} }
    var host = location.hostname.replace(/^www\./, "");
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (/^_ga/.test(name)) {
        ["", "; domain=" + host, "; domain=." + host].forEach(function (d) { document.cookie = name + "=; path=/; max-age=0" + d; });
      }
    });
  }
  function stripImpact() {
    document.querySelectorAll('script[src*="impactcdn.com"]').forEach(function (s) { if (s.parentNode) s.parentNode.removeChild(s); });
    try { window.impactStat = function () {}; } catch (e) {}
  }
  if (consentChoice() === "essential") stripImpact();

  function setupNav() {
    var header = document.querySelector(".site-header");
    var nav = document.querySelector(".site-nav");
    if (!header || !nav || $("sf-nav-toggle")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "sf-nav-toggle";
    btn.className = "nav-toggle";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "sf-nav");
    btn.setAttribute("aria-label", uiWord("open"));
    btn.innerHTML = "<span></span><span></span><span></span>";
    nav.id = nav.id || "sf-nav";
    header.querySelector(".wrap").appendChild(btn);
    btn.addEventListener("click", function () {
      var on = header.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(on));
      btn.setAttribute("aria-label", uiWord(on ? "close" : "open"));
    });
  }

  function fixAvatars() {
    document.querySelectorAll(".avatar").forEach(function (el) {
      var img = el.querySelector("img");
      var bits = [];
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3 && n.textContent.trim()) bits.push(n.textContent.trim());
      });
      var initials = el.getAttribute("data-initials") || bits.join("");
      if (initials) el.setAttribute("data-initials", initials);
      bits.forEach(function () {
        el.childNodes.forEach(function (n) { if (n.nodeType === 3) n.textContent = ""; });
      });
      if (img && !img.getAttribute("alt")) {
        var name = (el.nextElementSibling && el.nextElementSibling.textContent) || (el.closest("h1") && el.closest("h1").textContent) || "";
        name = name.replace(/\s*review.*$/i, "").trim() || "Provider";
        img.setAttribute("alt", name + " logo");
      }
    });
  }

  function setupLanguage() {
    var b = $("sf-lang"), box = $("sf-lang-box");
    if (!b || !box) return;
    var fresh = b.cloneNode(true);
    b.parentNode.replaceChild(fresh, b);
    b = fresh;
    var langs = (cfg.translateLanguages || "en,fr,ar,sw,pt").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    var names = { en: "English", fr: "Français", ar: "العربية", sw: "Kiswahili", pt: "Português", ha: "Hausa", yo: "Yorùbá", am: "አማርኛ", so: "Soomaali" };
    if (!$("sf-lang-choices")) {
      var row = document.createElement("div");
      row.id = "sf-lang-choices";
      row.className = "lang-choices";
      langs.forEach(function (id) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = names[id] || id;
        btn.setAttribute("data-lang", id);
        row.appendChild(btn);
      });
      var wrap = box.querySelector(".wrap") || box;
      wrap.insertBefore(row, wrap.querySelector(".lang-note") || wrap.firstChild);
    }
    function loadGoogle() {
      if (document.getElementById("sf-gt-script")) return;
      window.sfTranslateInit = function () {
        if (!window.google || !google.translate) return;
        new google.translate.TranslateElement({ pageLanguage: "en", includedLanguages: langs.join(","), autoDisplay: false, layout: google.translate.TranslateElement.InlineLayout.SIMPLE }, "google_translate_element");
      };
      var s = document.createElement("script");
      s.id = "sf-gt-script";
      s.src = "https://translate.google.com/translate_a/element.js?cb=sfTranslateInit";
      s.async = true;
      document.head.appendChild(s);
    }
    function applyLang(id) {
      var native = { en: "/", fr: "/fr/", sw: "/sw/", ar: "/ar/" };
      if (native[id] && (location.pathname === "/" || /^\/(fr|sw|ar)\/?$/.test(location.pathname))) { location.href = native[id]; return; }
      document.cookie = "googtrans=" + (id === "en" ? ";path=/;max-age=0" : "/en/" + id + ";path=/");
      if (id === "en") { location.hash = ""; location.reload(); return; }
      if (!allowOptional()) {
        var note = box.querySelector(".lang-note");
        if (note) note.textContent = "Accept optional scripts in the banner to translate the page, or keep it in English.";
        return;
      }
      loadGoogle();
      setTimeout(function () { location.reload(); }, 80);
    }
    b.addEventListener("click", function () {
      var open = box.hidden;
      box.hidden = !open;
      b.setAttribute("aria-expanded", String(open));
    });
    box.addEventListener("click", function (e) {
      var lang = e.target.closest && e.target.closest("[data-lang]");
      if (lang) applyLang(lang.getAttribute("data-lang"));
    });
    var m = document.cookie.match(/googtrans=.en.([a-zA-Z-]+)/);
    if (m && m[1] !== "en" && allowOptional()) loadGoogle();
  }

  function trackerOn() { return !!(cfg.ga4 || cfg.gtm || cfg.clarity) && !noCount() && !visitorDC; }
  // Every outbound partner click (/go/<id>) as one GA4 event, "partner_click", so it can be marked a
  // key event: which partner, which kind (transfer, flights, esim, trip extra, sponsor), which route
  // or country, and which kind of page sent it.
  function goEvent(href, extra) {
    try {
      var u = new URL(href, location.href), id = (u.pathname.split("/go/")[1] || "").split("/")[0], r = u.searchParams.get("r") || "";
      var kind = id === "flights" ? "flights" : id === "esim" ? "esim" : /^fly-/.test(r) ? "trip_extra" : /^build-/.test(r) ? "sponsor" : "transfer";
      var page = location.pathname.split("/").filter(Boolean)[0] || "home";
      var p = { partner: id, partner_kind: kind, route: r, page_type: page };
      if (u.searchParams.get("o")) p.flight = u.searchParams.get("o") + "-" + (u.searchParams.get("d") || "");
      if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
      sfEvent("partner_click", p);
    } catch (err) {}
  }
  function sfEvent(name, params) {
    if (!allowAnalytics() || !trackerOn()) return;
    window.dataLayer = window.dataLayer || [];
    var payload = { event: name };
    if (params) Object.keys(params).forEach(function (k) { payload[k] = params[k]; });
    window.dataLayer.push(payload);
    if (window.gtag) window.gtag("event", name, params || {});
  }
  function loadTrackers() {
    if (!trackerOn()) return;
    window.dataLayer = window.dataLayer || [];
    // Google Analytics: on with "Accept", or by default where the visitor's country doesn't need opt-in.
    if (cfg.ga4 && allowAnalytics() && !window.__sfGA) {
      window.__sfGA = true;
      try { window["ga-disable-" + cfg.ga4] = false; } catch (e) {}
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.ga4);
      document.head.appendChild(s);
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", cfg.ga4, { allow_google_signals: allowOptional(), allow_ad_personalization_signals: allowOptional() });
    }
    // Tag Manager and Clarity (session recording) stay opt-in for everyone.
    if (!allowOptional() || window.__sfTrackers) return;
    window.__sfTrackers = true;
    if (cfg.gtm) {
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      var g = document.createElement("script");
      g.async = true;
      g.src = "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.gtm);
      document.head.appendChild(g);
    }
    if (cfg.clarity) {
      (function (c, l, a, r, i) {
        c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        var t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + encodeURIComponent(i);
        var y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
      })(window, document, "clarity", "script", cfg.clarity);
    }
  }
  function loadImpact() {
    if (!allowOptional() || !cfg.impactSrc || document.querySelector('script[src*="impactcdn.com"]')) return;
    var s = document.createElement("script");
    s.async = true;
    s.src = cfg.impactSrc;
    document.head.appendChild(s);
  }
  // Travelpayouts Drive: travel offers, only on pages whose build sets driveSrc (the flying-home pages), after consent.
  function loadDrive() {
    if (!allowOptional() || !cfg.driveSrc || document.querySelector('script[src*="emrldco.com"]')) return;
    var s = document.createElement("script");
    s.async = true;
    s.setAttribute("data-cmp-ab", "2");
    s.src = cfg.driveSrc;
    document.head.appendChild(s);
  }
  function loadAds() {
    if (!allowOptional() || !cfg.adsenseClient || document.getElementById("sf-ads")) return;
    var s = document.createElement("script");
    s.id = "sf-ads";
    s.async = true;
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(cfg.adsenseClient);
    s.crossOrigin = "anonymous";
    document.head.appendChild(s);
    s.addEventListener("load", function () { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {} });
  }
  function escText(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function readList(key) {
    try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { return []; }
  }

  // ---- returning senders (no account): saved routes, savings estimate, share result ----
  function routeStore() { try { return JSON.parse(localStorage.getItem("sf-routes") || "[]"); } catch (e) { return []; } }
  function setRouteStore(list) { try { localStorage.setItem("sf-routes", JSON.stringify(list.slice(0, 20))); } catch (e) {} }
  function routeLabel(route) { return route.split("-").map(function (x) { return x.charAt(0).toUpperCase() + x.slice(1); }).join(" to "); }
  function receiverOf(route) { var id = route.split("-").slice(1).join("-"); return ((S.corridors && S.corridors.receivers) || []).find(function (r) { return r.id === id; }) || null; }
  function moneyShort(v, cur) { if (!cur) return ""; return cur + " " + (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en") : v.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })); }
  // Feed options for a route: tiers (prices at several amounts) and the receiving country, so a quote for a
  // currency shared by several countries (USD, XOF) is only used when it was priced for this country.
  function feedOpts(route, r) {
    var n = 0;
    ((S.corridors && S.corridors.receivers) || []).forEach(function (x) { if (x.currency === r.currency) n++; });
    return { feedTiers: (S.feedTiers || {})[route] || null, country: r.iso2, sharedCurrency: n > 1 };
  }
  function bestFor(route, amount) {
    var parts = route.split("-"), from = parts[0], to = parts.slice(1).join("-");
    var s = ((S.corridors && S.corridors.senders) || []).find(function (x) { return x.id === from; });
    var r = ((S.corridors && S.corridors.receivers) || []).find(function (x) { return x.id === to; });
    if (!s || !r) return null;
    var rows = R.rank(Object.assign({ list: S.quotes[route] || [], feed: S.feed[route] || null, providers: S.providers, amount: amount, payout: "all", payIn: "all", promo: false, mid: R.midRate(S.mid, s.currency, r.currency), now: Date.now(), staleH: (cfg.staleAfterHours || 36), hideH: (cfg.hideAfterHours || 72), handLockH: (cfg.preferAutoAfterHours || cfg.handLockHours || 6), refAmount: (cfg.defaultAmounts || {})[s.currency] }, feedOpts(route, r)));
    var fresh = rows.filter(function (x) { return !x.stale; });
    return fresh.length ? { gets: fresh[0].gets, name: fresh[0].p.name } : null;
  }
  function savedLink(r) {
    var parts = r.route.split("-"), s = ((S.corridors && S.corridors.senders) || []).find(function (x) { return x.id === parts[0]; });
    var standard = cfg.amountPages && s && (cfg.amountPages[s.currency] || []).indexOf(r.amount) > -1;
    return (root || "/") + "send-money/" + r.route + "/" + (standard ? r.amount + "/" : "?amount=" + encodeURIComponent(r.amount));
  }
  function renderYourRoutes() {
    var wrap = $("sf-your-routes"), box = $("sf-your-routes-list");
    if (!wrap || !box) return;
    var list = routeStore();
    if (!list.length) { wrap.hidden = true; return; }
    box.innerHTML = "<ul>" + list.map(function (r) {
      var best = bestFor(r.route, r.amount), cur = receiverOf(r.route) ? receiverOf(r.route).currency : "";
      var change = best && r.lastGets > 0 ? best.gets - r.lastGets : null;
      return '<li><a href="' + escText(savedLink(r)) + '">' + escText(r.label || routeLabel(r.route)) + "</a><span>" + (best ? escText(best.name) + " · " + escText(moneyShort(best.gets, cur)) : "Checking today's rates…") + (change != null ? " · " + (change >= 0 ? "+" : "") + escText(moneyShort(change, cur)) + " since your last visit" : "") + "</span></li>";
    }).join("") + "</ul>";
    wrap.hidden = false;
    var sends = []; try { sends = JSON.parse(localStorage.getItem("sf-sends") || "[]"); } catch (e) {}
    var sav = $("sf-savings");
    if (sav) {
      if (!sends.length) { sav.hidden = true; return; }
      var cur = receiverOf(sends[0].route) ? receiverOf(sends[0].route).currency : "";
      var total = sends.reduce(function (a, x) { return a + Math.max(0, (x.gets || 0) - (x.average || 0)); }, 0);
      sav.textContent = "You've sent " + sends.length + " time" + (sends.length === 1 ? "" : "s") + " with SendFair and received about " + moneyShort(total, cur) + " more than the regional average cost. This is an estimate based on our check at the time, not a guarantee.";
      sav.hidden = false;
    }
  }
  function saveRoute(route, amount) {
    if (!route) return;
    amount = Math.round(amount);
    if (!(amount > 0)) return;
    var list = routeStore().filter(function (r) { return !(r.route === route && r.amount === amount); });
    var best = bestFor(route, amount), label = routeLabel(route);
    try { var p = window.prompt("Name this route (for example, “Mum in Kisumu”)", label); if (p && p.trim()) label = p.trim().slice(0, 40); } catch (e) {}
    list.unshift({ route: route, amount: amount, payout: S.payout, label: label, lastGets: best ? best.gets : null, savedAt: new Date().toISOString() });
    setRouteStore(list);
    renderYourRoutes();
    sfEvent("save_route", { route: route, amount: amount });
  }
  function maybeRecordSend(a) {
    var href = a.getAttribute("href") || "";
    var m = href.match(/\/go\/([^?]+)\?r=([a-z-]+)/);
    if (!m) return;
    var route = m[2];
    if (!routeStore().some(function (r) { return r.route === route; })) return;
    var amount = parseFloat(($("sf-amount") || {}).value) || 0, best = bestFor(route, amount);
    if (!best || !(amount > 0)) return;
    var rec = receiverOf(route), s = ((S.corridors && S.corridors.senders) || []).find(function (x) { return route.indexOf(x.id + "-") === 0; });
    var mid = s && rec ? R.midRate(S.mid, s.currency, rec.currency) : null;
    var avg = mid ? amount * mid * (1 - ((cfg.regionalAverageCost || {}).percent || 8.46) / 100) : 0;
    try {
      var list = JSON.parse(localStorage.getItem("sf-sends") || "[]");
      list.unshift({ date: new Date().toISOString(), route: route, amount: amount, provider: (S.providers[decodeURIComponent(m[1])] || {}).name || decodeURIComponent(m[1]), gets: best.gets, average: avg });
      localStorage.setItem("sf-sends", JSON.stringify(list.slice(0, 50)));
    } catch (e) {}
    sfEvent("saved_route_send", { route: route });
  }
  function currentAmount(btn) {
    var v = parseFloat(($("sf-amount") || {}).value);
    return v > 0 ? Math.round(v) : (Math.round(parseFloat(btn.getAttribute("data-amount"))) || 0);
  }
  function shareImageUrl(btn, amount, story) {
    var base = (SF.siteUrl || location.origin).replace(/\/$/, "");
    return base + "/og/result.png?route=" + encodeURIComponent(btn.getAttribute("data-route") || "") + "&amount=" + encodeURIComponent(Math.round(amount)) + (story ? "&size=story" : "");
  }
  function sharePageLink(btn, amount) {
    var base = (SF.siteUrl || location.origin).replace(/\/$/, "");
    return base + "/send-money/" + (btn.getAttribute("data-route") || "") + "/?amount=" + encodeURIComponent(Math.round(amount)) + "&ref=share";
  }
  function prepareFallbacks(btn) {
    var amount = currentAmount(btn), link = sharePageLink(btn, amount), text = "What arrives for a transfer today, compared by SendFair: ";
    var fb = $("sf-fb"), x = $("sf-x");
    if (fb) fb.href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(link);
    if (x) x.href = "https://twitter.com/intent/tweet?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(text);
    var wa = $("sf-wa-text"); if (wa) wa.onclick = function () { window.open("https://wa.me/?text=" + encodeURIComponent(text + " " + link), "_blank"); };
    var dl = $("sf-download"); if (dl) dl.onclick = function () { window.open(shareImageUrl(btn, amount, true), "_blank"); };
    var c2 = $("sf-copy2"); if (c2) c2.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { var m = $("sf-share-msg"); if (m) m.textContent = "Link copied."; }); };
  }
  function shareResult(btn) {
    var amount = currentAmount(btn), link = sharePageLink(btn, amount);
    sfEvent("share_result", { route: btn.getAttribute("data-route"), amount: amount, method: navigator.share ? "web" : "fallback" });
    if (navigator.share) {
      fetch(shareImageUrl(btn, amount)).then(function (r) { return r.ok ? r.blob() : null; }).then(function (blob) {
        var text = "Compare what actually arrives: " + link;
        if (blob && navigator.canShare) {
          var file = new File([blob], "sendfair-result.png", { type: "image/png" });
          if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], text: text, title: "SendFair result" }).catch(function () {}); return; }
        }
        navigator.share({ text: text, url: link, title: "SendFair result" }).catch(function () {});
      }).catch(function () { navigator.share({ text: "Compare what actually arrives: " + link, url: link }).catch(function () {}); });
      return;
    }
    var panel = $("sf-share-more"); if (panel) panel.hidden = false;
    prepareFallbacks(btn);
  }
  function renderComments() {
    var box = $("sf-comments"); if (!box) return;
    var list = S.comments || [];
    if (!list.length) { box.hidden = true; return; }
    box.querySelector("ul").innerHTML = list.map(function (c) {
      return '<li><span class="c-meta">' + escText((c.provider || "") + " · " + String(c.at || "").slice(0, 10)) + (c.rating ? " · " + c.rating + "/5" : "") + "</span><p>" + escText(c.text || "") + "</p></li>";
    }).join("");
    box.hidden = false;
  }
  function setupDiscovery() {
    loadTrackers();
    var article = document.querySelector("[data-guide]");
    if (article) {
      var slug = article.getAttribute("data-guide");
      var read = readList("sf-read").filter(function (s) { return s !== slug; });
      read.unshift(slug);
      try { localStorage.setItem("sf-read", JSON.stringify(read.slice(0, 30))); } catch (e) {}
      sfEvent("article_view", { article: slug });
      var saveBtn = document.querySelector("[data-save]");
      if (saveBtn && readList("sf-saved").some(function (x) { return x.path === saveBtn.getAttribute("data-save"); })) saveBtn.textContent = "Saved";
    }
    var savedBox = document.getElementById("sf-saved");
    if (savedBox) {
      var saved = readList("sf-saved");
      if (saved.length) {
        document.getElementById("sf-saved-list").innerHTML = saved.map(function (x) {
          return "<li><a href=\"" + escText((root || "/") + x.path) + "\">" + escText(x.title) + "</a></li>";
        }).join("");
        savedBox.hidden = false;
      }
    }
    if (article) {
      fetch((root || "/") + "data/search.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (data) {
        var items = (data.items || []).filter(function (it) { return it.kind === "guide" && it.slug; });
        var interest = readList("sf-saved").map(function (x) { return x.slug; }).concat(readList("sf-read"));
        var tags = {};
        items.forEach(function (it) {
          if (interest.indexOf(it.slug) !== -1 && it.slug !== article.getAttribute("data-guide")) (it.tags || []).forEach(function (t) { tags[t] = 1; });
        });
        if (!Object.keys(tags).length) return;
        var recs = items.filter(function (it) {
          return it.slug !== article.getAttribute("data-guide") && (it.tags || []).some(function (t) { return tags[t]; });
        }).slice(0, 4);
        if (!recs.length) return;
        var box = document.createElement("div");
        box.id = "sf-also";
        box.innerHTML = "<h2>From guides you opened</h2><ul class=\"route-links\">" + recs.map(function (it) {
          return "<li><a href=\"" + escText((root || "/") + it.url) + "\">" + escText(it.title) + "</a></li>";
        }).join("") + "</ul><p class=\"note\">Chosen on this device from guides you opened or saved that share a topic. Nothing is sent to SendFair.</p>";
        var related = document.getElementById("related");
        if (related && related.parentNode) related.parentNode.insertBefore(box, related);
        else article.appendChild(box);
      }).catch(function () {});
    }
    document.addEventListener("click", function (e) {
      var save = e.target.closest && e.target.closest("[data-save]");
      if (save) {
        var path = save.getAttribute("data-save");
        var list = readList("sf-saved");
        var at = list.findIndex(function (x) { return x.path === path; });
        if (at >= 0) { list.splice(at, 1); save.textContent = "Save"; }
        else list.unshift({ path: path, title: save.getAttribute("data-title") || "", slug: article ? article.getAttribute("data-guide") : "" });
        try { localStorage.setItem("sf-saved", JSON.stringify(list.slice(0, 40))); } catch (err) {}
      }
      var copy = e.target.closest && e.target.closest("[data-copy]");
      if (copy) {
        var url = copy.getAttribute("data-copy");
        var msg = copy.parentNode.querySelector(".share-msg");
        var done = function () { if (msg) msg.textContent = "Link copied."; };
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { if (msg) msg.textContent = url; });
        else if (msg) msg.textContent = url;
        sfEvent("share", { method: "copy" });
      }
      var fol = e.target.closest && e.target.closest("[data-follow]");
      if (fol) sfEvent("follow_click", { platform: fol.getAttribute("data-follow") });
      var shareA = e.target.closest && e.target.closest(".share a");
      if (shareA) sfEvent("share", { method: (shareA.textContent || "").trim() });
      var go = e.target.closest && e.target.closest('a[href*="go/"]');
      if (go && /\/go\//.test(go.href)) { sfEvent("cta", { link: go.getAttribute("href") }); goEvent(go.href); maybeRecordSend(go); }
      var shareBtn = e.target.closest && e.target.closest("#sf-share-result");
      if (shareBtn) { e.preventDefault(); shareResult(shareBtn); return; }
      var saveBtn = e.target.closest && e.target.closest("#sf-save-route");
      if (saveBtn) { e.preventDefault(); saveRoute(saveBtn.getAttribute("data-route"), currentAmount(saveBtn)); saveBtn.textContent = "Saved"; return; }
    });
    document.addEventListener("submit", function (e) {
      var f = e.target;
      if (f && (f.id === "sf-alert-form" || f.id === "sf-exit-form" || (f.classList && f.classList.contains("news-form")))) sfEvent("newsletter", {});
      if (f && f.classList && f.classList.contains("fly-form")) {
        if (SF.resolveFlight && SF.resolveFlight(f) === false) { e.preventDefault(); return; }
        var fd = new FormData(f);
        goEvent(location.origin + "/go/flights?r=" + encodeURIComponent(fd.get("r") || "") + "&o=" + encodeURIComponent(fd.get("o") || "") + "&d=" + encodeURIComponent(fd.get("d") || ""), { search: "form", adults: String(fd.get("pax") || "1"), one_way: fd.get("ret") ? "no" : "yes" });
      }
      if (f && f.classList && f.classList.contains("qc-wait")) sfEvent("quote_check_waitlist", {});
    });
    var form = document.getElementById("sf-search");
    if (form) {
      var input = document.getElementById("sf-q");
      var section = document.getElementById("sf-search-section");
      var out = document.getElementById("sf-search-out");
      var suggest = document.getElementById("sf-search-suggest");
      var index = [];
      function recent() {
        var list = readList("sf-searches");
        if (!suggest || input.value || !list.length) { if (suggest && !input.value) suggest.innerHTML = ""; return; }
        suggest.innerHTML = list.slice(0, 6).map(function (q) { return "<button type=\"button\" data-q=\"" + escText(q) + "\">" + escText(q) + "</button>"; }).join("");
      }
      function run(q) {
        var words = q.toLowerCase().split(/\s+/).filter(Boolean);
        var kind = section ? section.value : "";
        var hits = index.filter(function (item) {
          if (kind && item.kind !== kind) return false;
          var hay = (item.title + " " + (item.description || "") + " " + (item.tags || []).join(" ")).toLowerCase();
          return words.every(function (w) { return hay.indexOf(w) !== -1; });
        }).slice(0, 20);
        if (!hits.length) {
          out.innerHTML = "<p>Nothing matched. Try a country, a fee, or a permit. Start from the <a href=\"" + escText(root || "/") + "guides/\">guides</a> or the <a href=\"" + escText(root || "/") + "cost-to-build/\">house calculator</a>.</p>";
          return;
        }
        out.innerHTML = "<ul class=\"route-links\">" + hits.map(function (h) {
          return "<li><a href=\"" + escText((root || "/") + h.url) + "\">" + escText(h.title) + "</a></li>";
        }).join("") + "</ul>";
      }
      fetch((root || "/") + "data/search.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (data) {
        index = data.items || [];
        var params = new URLSearchParams(location.search);
        if (params.get("section") && section) section.value = params.get("section");
        if (params.get("q")) { input.value = params.get("q"); run(params.get("q")); }
        recent();
      }).catch(function () { out.textContent = "Search could not load on this copy of the page."; });
      input.addEventListener("input", function () {
        var q = input.value.trim().toLowerCase();
        if (!suggest) return;
        if (q.length < 2) { recent(); return; }
        var tips = index.filter(function (item) { return item.title.toLowerCase().indexOf(q) !== -1; }).slice(0, 5);
        suggest.innerHTML = tips.map(function (item) { return "<button type=\"button\" data-q=\"" + escText(item.title) + "\">" + escText(item.title) + "</button>"; }).join("");
      });
      suggest && suggest.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("[data-q]");
        if (!b) return;
        input.value = b.getAttribute("data-q");
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true }));
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = input.value.trim();
        if (!q) return;
        var list = [q].concat(readList("sf-searches").filter(function (x) { return x !== q; })).slice(0, 8);
        try { localStorage.setItem("sf-searches", JSON.stringify(list)); } catch (err) {}
        var query = "?q=" + encodeURIComponent(q) + (section && section.value ? "&section=" + encodeURIComponent(section.value) : "");
        history.replaceState(null, "", query);
        run(q);
        if (suggest) suggest.innerHTML = "";
        sfEvent("search", { search_term: q });
      });
    }
    if (cfg.newsletter && window.matchMedia("(min-width: 900px)").matches) {
      // Only a real leave: the pointer leaves through the top of the window after 30 seconds on the
      // page, never while the cookie choice is still on screen, and never over a field in use.
      var arrived = Date.now();
      document.addEventListener("mouseout", function (e) {
        if (e.clientY > 0 || e.relatedTarget) return;
        if (Date.now() - arrived < 30000) return;
        if (document.querySelector(".consent")) return;
        var ae = document.activeElement;
        if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return;
        try { if (sessionStorage.getItem("sf-exit")) return; sessionStorage.setItem("sf-exit", "1"); } catch (err) { return; }
        var box = document.createElement("div");
        box.className = "exit";
        var embed = String(cfg.newsletter).indexOf("embed-subscribe") !== -1 ? "<input type=\"hidden\" name=\"embed\" value=\"1\">" : "";
        box.innerHTML = "<form id=\"sf-exit-form\" action=\"" + escText(cfg.newsletter) + "\" method=\"post\"><h2>Before you go</h2><p>SendFair rate updates by email. We ask you to confirm the address first. Unsubscribe in every message.</p>" + embed + "<label class=\"label\" for=\"sf-exit-email\">Email</label><input id=\"sf-exit-email\" name=\"email\" type=\"email\" required><button type=\"submit\">Send me the rate</button> <button type=\"button\" data-exit-close>Not now</button></form>";
        document.body.appendChild(box);
        box.addEventListener("click", function (ev) { if (ev.target === box || (ev.target.closest && ev.target.closest("[data-exit-close]"))) box.remove(); });
      });
    }
    var vitals = {};
    try { vitals = JSON.parse(localStorage.getItem("sf-vitals") || "{}"); } catch (e) { vitals = {}; }
    function storeVitals() {
      vitals.at = new Date().toISOString();
      try { localStorage.setItem("sf-vitals", JSON.stringify(vitals)); } catch (e) {}
    }
    if (window.PerformanceObserver) {
      try { new PerformanceObserver(function (list) { var entries = list.getEntries(); var last = entries[entries.length - 1]; if (last) { vitals.lcp = Math.round(last.startTime); storeVitals(); } }).observe({ type: "largest-contentful-paint", buffered: true }); } catch (e) {}
      try { var cls = 0; new PerformanceObserver(function (list) { list.getEntries().forEach(function (en) { if (!en.hadRecentInput) cls += en.value; }); vitals.cls = Math.round(cls * 1000) / 1000; storeVitals(); }).observe({ type: "layout-shift", buffered: true }); } catch (e) {}
      try { new PerformanceObserver(function (list) { var entries = list.getEntries(); var last = entries[entries.length - 1]; if (last) { vitals.inp = Math.round(last.duration || 0); storeVitals(); } }).observe({ type: "event", buffered: true, durationThreshold: 40 }); } catch (e) {}
    }
    var vbox = document.getElementById("sf-vitals");
    if (vbox) vbox.textContent = (vitals.lcp || vitals.inp || vitals.cls != null) ? ("Last note in this browser: " + (vitals.lcp ? "largest paint " + vitals.lcp + " ms. " : "") + (vitals.inp ? "slow input " + vitals.inp + " ms. " : "") + (vitals.cls != null ? "layout shift " + vitals.cls + ". " : "") + "This is not a 75th-percentile field report.") : "No speed note in this browser yet. Open a public page, then come back. The note stays on this device.";
    var deskSearch = document.getElementById("sf-desk-searches");
    if (deskSearch) {
      var words = readList("sf-searches");
      deskSearch.textContent = words.length ? "Searches in this browser: " + words.join(", ") : "No searches stored in this browser.";
    }
  }
  // Words the script writes into the page, for the French, Swahili and Arabic pages (by <html lang>).
  function uiLang() { return (document.documentElement.getAttribute("lang") || "en").slice(0, 2); }
  function uiWords() {
    return {
    fr: { open: "Ouvrir le menu", close: "Fermer le menu", counted: "Les visites sont comptées. ", optional: "Les outils facultatifs restent désactivés tant que vous n'acceptez pas.", privacy: "Confidentialité", essential: "Essentiel seulement", accept: "Accepter" },
    sw: { open: "Fungua menyu", close: "Funga menyu", counted: "Ziara zinahesabiwa. ", optional: "Zana za hiari hubaki zimezimwa hadi ukubali.", privacy: "Faragha", essential: "Muhimu pekee", accept: "Kubali" },
    ar: { open: "افتح القائمة", close: "أغلق القائمة", counted: "نحسب عدد الزيارات. ", optional: "تبقى الأدوات الاختيارية متوقفة حتى توافق.", privacy: "الخصوصية", essential: "الضروري فقط", accept: "موافق" }
  };
  }
  function uiWord(k) {
    var en = { open: "Open menu", close: "Close menu", privacy: "Privacy", essential: "Essential only", accept: "Accept" };
    var w = uiWords()[uiLang()];
    return (w && w[k]) || en[k];
  }
  function consentCopy(gaOn) {
    var w = uiWords()[uiLang()];
    if (w) return (gaOn ? w.counted : "") + w.optional;
    var extra = ["Google Translate", "Impact (credits signups)"];
    if (cfg.ga4 && !gaOn) extra.push("Google Analytics");
    if (cfg.gtm) extra.push("Tag Manager");
    if (cfg.clarity) extra.push("Clarity");
    if (cfg.adsenseClient) extra.push("Google ads");
    var lead = gaOn ? "We count visits with Google Analytics; choose Essential only to turn it off. " : "";
    if (window.matchMedia && window.matchMedia("(max-width: 600px)").matches) {
      return (gaOn ? "Visits are counted. " : "") + "Optional tools stay off until you accept.";
    }
    return lead + "Optional tools: " + extra.join(", ") + ". Rates work without them.";
  }
  function setupConsentBar() {
    if (document.getElementById("sf-consent") || consentChoice()) {
      if (consentChoice() === "all") { loadTrackers(); loadImpact(); loadAds(); loadDrive(); }
      return;
    }
    readCountry(function () {
      if (consentChoice() || document.getElementById("sf-consent")) return;
      var gaOn = !!cfg.ga4 && analyticsDefaultOn() && !visitorDC;
      if (gaOn) loadTrackers();
      var bar = document.createElement("div");
      bar.id = "sf-consent";
      bar.className = "consent";
      bar.innerHTML = '<div class="wrap"><p>' + consentCopy(gaOn) + ' <a href="' + (root || "") + 'privacy/">' + uiWord("privacy") + '</a></p><div class="consent-actions"><button type="button" data-c="essential">' + uiWord("essential") + '</button><button type="button" class="btn" data-c="all">' + uiWord("accept") + '</button></div></div>';
      (document.body || document.documentElement).appendChild(bar);
      document.body.classList.add("has-consent");
      // Keep the Ask SendFair button just above the bar (see body.has-consent .ai-btn in style.css).
      var barHeight = function () { if (bar.isConnected) document.documentElement.style.setProperty("--sf-consent-h", bar.offsetHeight + "px"); };
      barHeight();
      window.addEventListener("resize", barHeight);
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-c]"); if (!b) return;
        var choice = b.getAttribute("data-c");
        try { localStorage.setItem("sf-consent", JSON.stringify(choice)); } catch (err) {}
        bar.remove();
        document.body.classList.remove("has-consent");
        window.removeEventListener("resize", barHeight);
        document.documentElement.style.removeProperty("--sf-consent-h");
        if (choice === "essential") { stripImpact(); stopAnalytics(); }
        if (choice === "all") {
          if (window.__sfGA && window.gtag) window.gtag("set", { allow_google_signals: true, allow_ad_personalization_signals: true });
          loadTrackers(); loadImpact(); loadAds(); loadDrive();
        }
        setupCookieSettings();
      });
    });
  }

  function prefetch(urls) {
    var run = function () {
      urls.forEach(function (href) {
        if (!href) return;
        var link = document.createElement("link");
        link.rel = "prefetch";
        link.as = "document";
        link.href = href;
        document.head.appendChild(link);
      });
    };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 2000 });
    else setTimeout(run, 1500);
  }

  function setupCookieSettings() {
    var btn = document.getElementById("sf-cookie-settings");
    if (!btn) return;
    if (!consentChoice()) { btn.hidden = true; return; }
    btn.hidden = false;
    if (btn.__sfBound) return;
    btn.__sfBound = true;
    btn.addEventListener("click", function () {
      try { localStorage.removeItem("sf-consent"); } catch (err) {}
      location.reload();
    });
  }
  function setupAiHelper() {
    if (document.getElementById("sf-ai-btn")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "sf-ai-btn";
    btn.className = "ai-btn";
    btn.setAttribute("aria-label", "Ask SendFair");
    // A visible word beside the icon (owner's ask, 25 Dec 2026), in the page's language.
    var askWord = { fr: "Demander", sw: "Uliza", ar: "اسأل" }[(document.documentElement.getAttribute("lang") || "en").slice(0, 2)] || "Ask";
    btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H8l-4 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span class="ai-btn-word" aria-hidden="true">' + askWord + '</span>';
    var panel = document.createElement("div");
    panel.id = "sf-ai";
    panel.className = "ai-panel";
    panel.hidden = true;
    panel.innerHTML = '<div class="ai-head"><strong>Ask SendFair</strong><button type="button" id="sf-ai-close" aria-label="Close">×</button></div>' +
      '<div class="ai-msgs" id="sf-ai-msgs"><div class="ai-msg ai-bot">Hi! Ask me about a route (e.g. "UK to Kenya for 250") or building a house.</div></div>' +
      '<form class="ai-form" id="sf-ai-form"><input id="sf-ai-input" placeholder="e.g. UK to Kenya for 250" autocomplete="off" aria-label="Your question"><button type="submit">Send</button></form>';
    document.body.appendChild(btn);
    document.body.appendChild(panel);
    function add(cls, text) {
      var d = document.createElement("div");
      d.className = "ai-msg " + cls;
      d.textContent = text;
      var box = document.getElementById("sf-ai-msgs");
      box.appendChild(d);
      box.scrollTop = box.scrollHeight;
    }
    function setAiOpen(open) {
      panel.hidden = !open;
      document.body.classList.toggle("ai-open", open);
      if (open) document.getElementById("sf-ai-input").focus();
    }
    btn.addEventListener("click", function () { setAiOpen(panel.hidden); });
    document.getElementById("sf-ai-close").addEventListener("click", function () { setAiOpen(false); });
    document.getElementById("sf-ai-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var input = document.getElementById("sf-ai-input");
      var q = input.value.trim();
      if (!q) return;
      input.value = "";
      add("ai-user", q);
      add("ai-bot", "…");
      fetch(root + "api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q })
      }).then(function (r) { return r.json(); }).then(function (d) {
        var msgs = document.getElementById("sf-ai-msgs");
        msgs.lastElementChild.textContent = d.answer || "Sorry, something went wrong.";
        msgs.scrollTop = msgs.scrollHeight;
      }).catch(function () {
        var msgs = document.getElementById("sf-ai-msgs");
        msgs.lastElementChild.textContent = "Sorry, couldn't reach the assistant. Try again.";
      });
    });
  }
  setupAiHelper();
  setupNav();
  fixAvatars();
  setupLanguage();
  setupConsentBar();
  setupCookieSettings();
  setupDiscovery();
  if (location.pathname.indexOf("/cost-to-build/") === -1) prefetch([root + "cost-to-build/"]);

  // Book a flight: suggest any city as the visitor types. This page has no rate table, and the
  // script returns just below when that table is missing, so the suggestions have to be set up first.
  // The matching rules stay in step with placeCode in src/partner-links.mjs.
  (function () {
    var inputs = document.querySelectorAll(".fly-place");
    if (!inputs.length) return;
    var places = null;
    function placeCode(raw) {
      var s = String(raw || "").replace(/\s+/g, " ").trim();
      if (!s || s.length > 80) return null;
      var paren = s.match(/\(([A-Za-z]{3})\)\s*$/);
      if (paren) return paren[1].toUpperCase();
      if (/^[A-Za-z]{3}$/.test(s)) return s.toUpperCase();
      if (!places) return null;
      var low = s.toLowerCase();
      var i, labelled = null;
      for (i = 0; i < places.length; i++) {
        if ((String(places[i][1]) + ", " + String(places[i][2])).toLowerCase() === low) { labelled = places[i][0]; break; }
      }
      if (labelled) return labelled;
      var named = [];
      for (i = 0; i < places.length; i++) if (String(places[i][1] || "").toLowerCase() === low) named.push(places[i]);
      if (!named.length) return null;
      if (named.length === 1) return named[0][0];
      named.sort(function (a, b) { return (b[3] || 0) - (a[3] || 0); });
      if ((named[0][3] || 0) > (named[1][3] || 0)) return named[0][0];
      var topScore = named[0][3] || 0;
      var pref = named.filter(function (p) { return (p[3] || 0) === topScore && p[4]; });
      return pref.length === 1 ? pref[0][0] : null;
    }
    function showError(form, text) {
      var el = form.querySelector(".fly-form-error");
      if (!el) return;
      el.hidden = !text;
      el.textContent = text || "";
    }
    SF.resolveFlight = function (form) {
      if (!places) return true;
      var from = form.querySelector('[name="o"]'), to = form.querySelector('[name="d"]');
      var o = placeCode(from && from.value), d = placeCode(to && to.value);
      if (!o || !d) { showError(form, "Choose a city from the list, or type its 3-letter airport code."); (o ? to : from).focus(); return false; }
      if (o === d) { showError(form, "Choose two different places."); to.focus(); return false; }
      showError(form, "");
      return true;
    };
    function matches(q) {
      var out = [], i;
      for (i = 0; i < places.length; i++) {
        var p = places[i];
        var name = String(p[1] || "").toLowerCase(), code = String(p[0] || "").toLowerCase();
        var word = name.split(/[^a-z0-9]+/).some(function (w) { return w.indexOf(q) === 0; });
        if (word || code.indexOf(q) === 0) out.push(p);
      }
      out.sort(function (a, b) {
        function rank(p) {
          var name = String(p[1] || "").toLowerCase(), code = String(p[0] || "").toLowerCase();
          var bucket = name.indexOf(q) === 0 ? 0 : code.indexOf(q) === 0 ? 1 : 2;
          return bucket * 10 + ((p[3] || 0) > 0 ? 0 : 1);
        }
        return rank(a) - rank(b) || (b[3] || 0) - (a[3] || 0) || String(a[1]).localeCompare(String(b[1]));
      });
      return out.slice(0, 8);
    }
    function closeList(input) {
      var list = input.parentNode.querySelector(".fly-suggest");
      if (list && list.parentNode) list.parentNode.removeChild(list);
      input.setAttribute("aria-expanded", "false");
    }
    function openList(input, items, active) {
      closeList(input);
      if (!items.length) { input.setAttribute("aria-expanded", "false"); return; }
      var list = document.createElement("ul");
      list.className = "fly-suggest";
      list.setAttribute("role", "listbox");
      items.forEach(function (p, n) {
        var li = document.createElement("li");
        li.setAttribute("role", "presentation");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", n === active ? "true" : "false");
        btn.innerHTML = escText(p[1]) + " <small>" + escText(p[2]) + " · " + escText(p[0]) + "</small>";
        btn.addEventListener("mousedown", function (e) { e.preventDefault(); });
        btn.addEventListener("click", function () {
          input.value = p[1] + " (" + p[0] + ")";
          closeList(input);
          showError(input.form, "");
          input.focus();
        });
        li.appendChild(btn);
        list.appendChild(li);
      });
      input.parentNode.appendChild(list);
      input.setAttribute("aria-expanded", "true");
    }
    inputs.forEach(function (input) {
      var active = -1, items = [];
      function refresh() {
        var q = input.value.replace(/\s+/g, " ").trim().toLowerCase();
        if (!places || q.length < 2 || /\([A-Za-z]{3}\)\s*$/.test(input.value)) { items = []; active = -1; closeList(input); return; }
        items = matches(q);
        active = items.length ? 0 : -1;
        openList(input, items, active);
      }
      input.addEventListener("input", refresh);
      input.addEventListener("focus", refresh);
      input.addEventListener("blur", function () { closeList(input); });
      input.addEventListener("keydown", function (e) {
        var list = input.parentNode.querySelector(".fly-suggest");
        if (!list) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!items.length) return;
          active = e.key === "ArrowDown" ? Math.min(items.length - 1, active + 1) : Math.max(0, active - 1);
          openList(input, items, active);
        } else if (e.key === "Enter" && active >= 0 && items[active]) {
          e.preventDefault();
          input.value = items[active][1] + " (" + items[active][0] + ")";
          closeList(input);
        } else if (e.key === "Escape") closeList(input);
      });
    });
    fetch(root + "data/flight-places.json", { cache: "force-cache" }).then(function (r) { return r.json(); }).then(function (data) {
      places = Array.isArray(data) ? data : [];
    }).catch(function () { places = null; });
  })();

  // These run on every page, before the comparison code below returns on pages without it.
  // Rate alerts box (one per page): email + route, optional target. With a target the alert is saved
  // through /api/alert; without one it is a weekly sign-up (kind "weekly") through the same endpoint.
  // While /api/alert answers 503 (email sending not switched on), the address goes to the newsletter
  // instead, and the visitor is told which one they got.
  (function () {
    var f = $("sf-alert-form");
    if (!f) return;
    var msg = $("sf-alert-msg"), btn = f.querySelector('button[type="submit"]');
    var from = $("sf-ab-from"), to = $("sf-ab-to"), amt = $("sf-ab-amount"), tgt = $("sf-ab-target");
    var demo = f.getAttribute("data-demo") === "1";
    var nl = f.getAttribute("action") || "";
    var siteKey = f.getAttribute("data-turnstile") || "";
    var touched = false, tsId = null, tsLoading = false;
    f.querySelectorAll(".ab-js").forEach(function (el) { el.hidden = false; });
    var defaults = cfg.defaultAmounts || {};
    function cur(sel) { var o = sel && sel.options[sel.selectedIndex]; return o ? o.getAttribute("data-cur") : ""; }
    function labels() {
      if ($("sf-ab-scur")) $("sf-ab-scur").textContent = cur(from);
      if ($("sf-ab-rcur")) $("sf-ab-rcur").textContent = cur(to);
    }
    if (from) from.addEventListener("change", function () { touched = true; var d = defaults[cur(from)]; if (d && amt) amt.value = d; if (tgt) { tgt.value = ""; tgt.placeholder = ""; } labels(); });
    if (to) to.addEventListener("change", function () { touched = true; if (tgt) { tgt.value = ""; tgt.placeholder = ""; } labels(); });
    // Follow the calculator's route until the visitor picks one in the box.
    SF.alertSync = function (c) {
      if (touched || !from || !to || !c || !c.s || !c.r) return;
      var changed = from.value !== c.s.id || to.value !== c.r.id;
      from.value = c.s.id; to.value = c.r.id; labels();
      if (changed && amt) amt.value = defaults[c.s.currency] || amt.value;
      var a = parseFloat(amt && amt.value), top = (c.amount === a) ? c.rows.filter(function (x) { return !x.stale; })[0] : null;
      if (tgt && !tgt.value) tgt.placeholder = top ? "e.g. " + Math.ceil(top.gets * 1.01 / (top.gets >= 1000 ? 100 : 1)) * (top.gets >= 1000 ? 100 : 1) : "";
    };
    function loadTurnstile() {
      if (!siteKey || tsLoading || tsId !== null) return;
      tsLoading = true;
      window.sfTsReady = function () {
        try { tsId = window.turnstile.render("#sf-ab-ts", { sitekey: siteKey }); } catch (e) {}
      };
      var sc = document.createElement("script");
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=sfTsReady";
      sc.async = true; sc.defer = true;
      document.head.appendChild(sc);
    }
    if (tgt) tgt.addEventListener("input", function () { if (tgt.value) loadTurnstile(); });
    if ($("sf-email")) $("sf-email").addEventListener("focus", loadTurnstile);
    function newsletter(email) {
      if (!nl) return Promise.reject(new Error("no newsletter"));
      var fd = new URLSearchParams();
      fd.append("email", email);
      if (/embed-subscribe/.test(nl)) fd.append("embed", "1");
      // The provider doesn't allow reading its reply from here, so a sent request counts as done.
      return fetch(nl, { method: "POST", mode: "no-cors", body: fd });
    }
    function postForm() { HTMLFormElement.prototype.submit.call(f); }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = ($("sf-email").value || "").trim();
      var target = parseFloat(tgt && tgt.value), amount = parseFloat(amt && amt.value);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Enter a valid email address."; $("sf-email").focus(); return; }
      if (demo) { msg.textContent = "Alerts are switched off in this preview."; return; }
      var later = "you'll get SendFair rate updates once you click the confirmation link we're sending to " + email + ".";
      function viaNewsletter(lead) {
        if (!nl) { btn.disabled = false; msg.textContent = (lead || "Sign-up isn't available right now.") + " Please try again later."; return; }
        msg.textContent = "Signing you up…";
        newsletter(email).then(function () {
          btn.disabled = false;
          msg.textContent = (lead ? lead + " Instead, " : "Almost done: ") + later;
        }).catch(function () { postForm(); });
      }
      var weekly = !(target > 0);
      btn.disabled = true;
      if (!weekly && !(amount > 0)) { btn.disabled = false; msg.textContent = "Enter the amount you plan to send."; amt.focus(); return; }
      var body = weekly
        ? { kind: "weekly", route: from.value + "-" + to.value, email: email, amount: amount > 0 ? amount : undefined }
        : { route: from.value + "-" + to.value, email: email, amount: amount, target: target };
      if (siteKey) {
        var tk = window.turnstile && tsId !== null ? window.turnstile.getResponse(tsId) : "";
        if (!tk) { btn.disabled = false; loadTurnstile(); msg.textContent = "Please complete the check below, then press the button again."; return; }
        body.turnstile = tk;
      }
      msg.textContent = "Saving…";
      fetch(f.getAttribute("data-api") || root + "api/alert", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
        .then(function (x) {
          if (window.turnstile && tsId !== null) try { window.turnstile.reset(tsId); } catch (e) {}
          if (x.status === 503) { viaNewsletter(weekly ? "Our weekly email isn't switched on yet." : "Target alerts aren't switched on yet, so your target wasn't saved."); return; }
          btn.disabled = false;
          if (!x.ok) { msg.textContent = x.d.error || "Could not save your alert. Try again."; return; }
          if (weekly) {
            msg.textContent = x.d.already ? "You're already signed up for this route's weekly email." : "Check your email: click the link we sent to " + email + " to start your free weekly rate email.";
            sfEvent("weekly_signup", { route: body.route });
            return;
          }
          msg.textContent = x.d.pending
            ? "Saved. We'll send a confirmation email to " + email + " within a day; click it to switch the alert on."
            : "Check your email: click the link we sent to " + email + " to switch the alert on. We'll email you once when the target is reached.";
          tgt.value = "";
        })
        .catch(function () { btn.disabled = false; msg.textContent = "Could not save your alert. Check your connection and try again."; });
    });
  })();

  // Services dropdown in the top menu: click to open, Escape or a click elsewhere closes it.
  (function () {
    var btn = document.getElementById("sf-svc-btn");
    if (!btn) return;
    var wrap = btn.parentNode;
    function set(open) { wrap.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); }
    btn.addEventListener("click", function (e) { e.stopPropagation(); set(!wrap.classList.contains("open")); });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && wrap.classList.contains("open")) { set(false); btn.focus(); } });
  })();

  // Service tiles on the homepage: count which ones people use.
  document.addEventListener("click", function (e) {
    var tile = e.target.closest && e.target.closest("[data-svc]");
    if (tile) sfEvent("service_tile_click", { service: tile.getAttribute("data-svc") });
  });

  // Other small scripts on the page (Quote Check) use the same consent-gated event helper.
  window.SF = SF;
  SF.track = sfEvent;
  SF.allowOptional = allowOptional;

  // Weekly rate email box on guide articles (no comparison tool there). Signs up through /api/alert
  // (kind "weekly"); while that answers 503 the address goes to the newsletter, as before.
  (function () {
    var f = document.querySelector("form.sf-weekly");
    if (!f) return;
    var msg = f.querySelector(".wk-msg"), btn = f.querySelector('button[type="submit"]');
    var mail = f.querySelector('input[type="email"]'), from = f.querySelector(".wk-from"), to = f.querySelector(".wk-to");
    var nl = f.getAttribute("action") || "", siteKey = f.getAttribute("data-turnstile") || "";
    var tsId = null, tsLoading = false;
    function loadTs() {
      if (!siteKey || tsLoading || tsId !== null) return;
      tsLoading = true;
      window.sfWkTsReady = function () { try { tsId = window.turnstile.render(f.querySelector(".wk-ts"), { sitekey: siteKey }); } catch (e) {} };
      var sc = document.createElement("script");
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=sfWkTsReady";
      sc.async = true; sc.defer = true;
      document.head.appendChild(sc);
    }
    if (mail) mail.addEventListener("focus", loadTs);
    function toNewsletter(email, lead) {
      var fd = new URLSearchParams();
      fd.append("email", email);
      if (/embed-subscribe/.test(nl)) fd.append("embed", "1");
      msg.textContent = "Signing you up…";
      fetch(nl, { method: "POST", mode: "no-cors", body: fd }).then(function () {
        btn.disabled = false;
        msg.textContent = lead + " Instead, you'll get SendFair rate updates once you click the confirmation link we're sending to " + email + ".";
      }).catch(function () { HTMLFormElement.prototype.submit.call(f); });
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = (mail.value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Enter a valid email address."; mail.focus(); return; }
      if (f.getAttribute("data-demo") === "1") { msg.textContent = "Sign-up is switched off in this preview."; return; }
      var body = { kind: "weekly", route: from.value + "-" + to.value, email: email };
      if (siteKey) {
        var tk = window.turnstile && tsId !== null ? window.turnstile.getResponse(tsId) : "";
        if (!tk) { loadTs(); msg.textContent = "Please complete the check above the button, then press it again."; return; }
        body.turnstile = tk;
      }
      btn.disabled = true;
      msg.textContent = "Saving…";
      fetch(f.getAttribute("data-api") || root + "api/alert", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
        .then(function (x) {
          if (window.turnstile && tsId !== null) try { window.turnstile.reset(tsId); } catch (err) {}
          if (x.status === 503 && nl) { toNewsletter(email, "Our weekly email isn't switched on yet."); return; }
          btn.disabled = false;
          if (!x.ok) { msg.textContent = x.d.error || "Could not sign you up. Try again."; return; }
          msg.textContent = x.d.already ? "You're already signed up for this route's weekly email." : "Check your email: click the link we sent to " + email + " to start your free weekly rate email.";
          sfEvent("weekly_signup", { route: body.route });
        })
        .catch(function () { btn.disabled = false; msg.textContent = "Could not sign you up. Check your connection and try again."; });
    });
  })();

  if (!$("sf-results") || !R) return;

  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function getJSON(p) {
    return fetch(root + p, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(p); return r.json(); });
  }
  function sender() { var v = $("sf-from").value; return S.corridors.senders.filter(function (s) { return s.id === v; })[0]; }
  function receiver() { var v = $("sf-to").value; return S.corridors.receivers.filter(function (s) { return s.id === v; })[0]; }
  function key() { return $("sf-from").value + "-" + $("sf-to").value; }
  function routeUrl(from, to) { return (SF.routeUrl || "").replace("{from}", from).replace("{to}", to); }
  function hrefFor(p, k) {
    if (cfg.trackClicks) return root + "go/" + encodeURIComponent(p.id) + "?r=" + encodeURIComponent(k);
    return (p.affiliateUrl || p.website).replace("{route}", k);
  }

  function loadMid() {
    return getJSON("data/midmarket.json").then(function (m) {
      if (m && m.demo) return m;
      var fresh = m && m.updatedAt && (Date.now() - new Date(m.updatedAt).getTime()) < 72 * 3600000;
      if (m && m.rates && Object.keys(m.rates).length && fresh) return m;
      return fetch("https://open.er-api.com/v6/latest/USD").then(function (r) { return r.json(); }).then(function (d) {
        if (d.result !== "success") throw new Error("rates");
        return { base: "USD", updatedAt: new Date(d.time_last_update_unix * 1000).toISOString(), rates: d.rates };
      }).catch(function () { return m; });
    }).catch(function () { return null; });
  }

  function loadReports() {
    if (cfg.demo) {
      S.comments = [];
      return getJSON("data/reports-demo.json").then(function (d) { S.reports = (d.routes || {})[key()] || {}; }).catch(function () { S.reports = {}; });
    }
    if (!cfg.reportsEnabled) { S.reports = {}; S.comments = []; return Promise.resolve(); }
    return fetch(root + "api/reports?route=" + encodeURIComponent(key())).then(function (r) { return r.ok ? r.json() : { providers: {} }; })
      .then(function (d) { S.reports = d.providers || {}; S.comments = d.comments || []; renderComments(); }).catch(function () { S.reports = {}; S.comments = []; });
  }

  function fillSelects() {
    var opt = function (x) { return '<option value="' + x.id + '">' + R.esc(x.label || x.name) + " (" + x.currency + ")</option>"; };
    $("sf-from").innerHTML = S.corridors.senders.map(opt).join("");
    $("sf-to").innerHTML = S.corridors.receivers.map(opt).join("");
    var last = store.get("sf-last") || {};
    var qs = new URLSearchParams(location.search);
    $("sf-from").value = qs.get("from") || SF.from || last.from || "uk";
    $("sf-to").value = qs.get("to") || SF.to || last.to || "kenya";
    var cur = sender().currency;
    var qAmt = parseFloat(qs.get("amount"));
    $("sf-amount").value = qAmt > 0 ? qAmt : (SF.amount > 0 ? SF.amount : (last.amount && last.currency === cur ? last.amount : (cfg.defaultAmounts || {})[cur] || 300));
    if (last.payout && R.LABEL[last.payout]) setPayout(last.payout);
    if (last.payIn) S.payIn = last.payIn;
    if (last.promo) S.promo = !!last.promo;
    if (SF.routeUrl && location.pathname.indexOf("/send-money/") === -1) {
      prefetch([SF.routeUrl.replace("{from}", $("sf-from").value).replace("{to}", $("sf-to").value)]);
    }
  }

  function setPayout(v) {
    S.payout = v;
    document.querySelectorAll("[data-payout]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-payout") === v)); });
  }

  function context() {
    var s = sender(), r = receiver(), k = key();
    var entered = parseFloat($("sf-amount").value);
    var target = S.mode === "get" ? (entered > 0 ? entered : 0) : undefined;
    var amount = target === undefined ? entered : NaN;
    var mid = R.midRate(S.mid, s.currency, r.currency);
    var list = S.quotes[k] || [];
    // First-transfer offers only count on a route where a checked quote publishes one.
    var hasPromo = routeHasPromo(list, S.feed[k]);
    var promo = S.promo && hasPromo;
    var opts = { list: list, feed: S.feed[k] || null, providers: S.providers, amount: amount, target: target, payout: S.payout, payIn: S.payIn, promo: promo, customer: promo ? "new" : "", mid: mid, now: Date.now(), staleH: cfg.staleAfterHours || 36, hideH: cfg.hideAfterHours || 72, handLockH: cfg.preferAutoAfterHours || cfg.handLockHours || 6, refAmount: (cfg.defaultAmounts || {})[s.currency] };
    Object.assign(opts, feedOpts(k, r));
    var rows = R.rank(opts);
    var allRows = (S.payout === "all" && S.payIn === "all") ? rows : R.rank(Object.assign({}, opts, { payout: "all", payIn: "all" }));
    var hist = Object.keys((S.history || {}).days || {}).sort().map(function (d) { var e = S.history.days[d][k] || {}; return { d: d, mid: e.mid, best: e.best }; }).filter(function (e) { return e.mid || e.best; });
    if (target !== undefined) { var top0 = rows.filter(function (x) { return !x.stale; })[0]; amount = top0 ? top0.pay : NaN; }
    var from = $("sf-from").value, coverage = S.coverage[k] && S.coverage[k].length ? S.coverage[k] : Object.keys(S.providers).filter(function (id) { var p = S.providers[id]; return !p.sendsFrom || p.sendsFrom.indexOf(from) > -1; });
    var ranked = {};
    // Pending means "no checked price", not "hidden by the cash or mobile filter".
    allRows.forEach(function (x) { ranked[x.p.id] = 1; });
    ["lemfi", "nala", "mukuru"].forEach(function (id) {
      var p = S.providers[id];
      if (p && (!p.sendsFrom || p.sendsFrom.indexOf(from) > -1) && coverage.indexOf(id) < 0) coverage = coverage.concat([id]);
    });
    return {
      s: s, r: r, key: k, amount: amount, target: target, payout: S.payout, payIn: S.payIn, promo: promo, hasPromo: hasPromo, mid: mid, rows: rows, allRows: allRows, hist: hist, open: S.open, now: Date.now(), timeStyle: "relative",
      list: list, feed: opts.feed, feedTiers: opts.feedTiers, country: opts.country, sharedCurrency: opts.sharedCurrency, refAmount: opts.refAmount, staleH: opts.staleH, hideH: opts.hideH, handLockH: opts.handLockH, providers: S.providers,
      anyQuotes: list.length > 0, reports: S.reports, hrefFor: hrefFor, disclosureHref: SF.disclosureHref || "#",
      checkList: coverage.map(function (id) { return S.providers[id]; }).filter(Boolean),
      pending: coverage.map(function (id) { return S.providers[id]; }).filter(function (p) { return p && !ranked[p.id]; }),
      ssa: !!(R.SSA && R.SSA[r.id]),
      avgPct: (cfg.regionalAverageCost || {}).percent || 8.46, avgLabel: (cfg.regionalAverageCost || {}).label || "",
      midUpdated: R.midAt ? R.midAt(S.mid, s.currency, r.currency) : S.mid && S.mid.updatedAt, quotesUpdated: S.quotesUpdated,
      midPrev: S.mid && S.mid.previous ? R.midRate(S.mid.previous, s.currency, r.currency) : null, midPrevAt: S.mid && S.mid.previous && S.mid.previous.updatedAt
    };
  }

  function routeHasPromo(list, feed) {
    var all = (list || []).slice();
    if (feed) Object.keys(feed).forEach(function (id) { all.push(feed[id]); });
    return all.some(function (q) { return q && ((q.promo && Number(q.promo.rate) > 0) || (R.promoRate && R.promoRate(q) > 0)); });
  }

  // One-tap common amounts next to the amount box, in the sending currency.
  function renderQuick() {
    var box = $("sf-quick"); if (!box) return;
    box.hidden = S.mode === "get";
    var list = (cfg.quickAmounts || {})[sender().currency] || [];
    var cur = parseFloat($("sf-amount").value);
    if (cur > 0 && list.indexOf(cur) < 0) list = list.concat([cur]).sort(function (a, b) { return a - b; });
    box.innerHTML = list.map(function (a) { return '<button type="button" data-amt="' + a + '" aria-pressed="' + (a === cur) + '">' + (a >= 1000 ? a / 1000 + "k" : a) + "</button>"; }).join("");
  }

  function render() {
    renderQuick();
    var c = context();
    var get = S.mode === "get";
    $("sf-cur").textContent = c.s.currency;
    var mb = $("sf-mode");
    if (mb) {
      mb.innerHTML = (get ? "Get" : "Pay") + ' <span class="mode-cur">' + (get ? c.r.currency : c.s.currency) + '</span><span class="mode-ic" aria-hidden="true">⇄</span>';
      mb.setAttribute("aria-label", (get ? "Get " + c.r.currency : "Pay " + c.s.currency) + ": switch to " + (get ? "the amount you pay" : "the amount they need"));
      var lab = $("sf-amount-label"); if (lab) lab.textContent = get ? "They need to receive" : "You pay in total";
      $("sf-amount").closest(".amount-wrap").classList.toggle("is-get", get);
    }
    if (!get) store.set("sf-last", { from: c.s.id, to: c.r.id, amount: c.amount, currency: c.s.currency, payout: S.payout, payIn: S.payIn, promo: S.promo });
    $("sf-meta").innerHTML = R.metaLine(c);
    $("sf-note").textContent = c.r.note || "";
    $("sf-note").hidden = !c.r.note;
    $("sf-results").innerHTML = R.renderResults(c);
    if (!c.hasPromo) dropPromoHint($("sf-results"));
    if ($("sf-picks")) $("sf-picks").innerHTML = R.picks(c);
    var wa = $("sf-wa");
    if (wa) {
      var url = SF.pageUrl || (SF.siteUrl + "/send-money/" + c.s.id + "-to-" + c.r.id + "/");
      wa.href = "https://wa.me/?text=" + encodeURIComponent(R.shareText(c, url));
      wa.setAttribute("data-url", url);
    }
    fillReportProviders(c);
    renderPhone(c);
    ensureFilters(c);
    var filters = document.querySelector(".filters-row");
    if (filters) filters.hidden = !c.anyQuotes;
    var extra = document.querySelector(".extra-filters");
    if (extra) extra.hidden = !c.anyQuotes;
    if (SF.alertSync) SF.alertSync(c);
    fixCopy(c);
  }

  function setPayIn(v) {
    S.payIn = v;
    document.querySelectorAll("[data-payin]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-payin") === v)); });
  }

  // The ranking note mentions the first-transfer button; leave that out where the button isn't shown.
  function dropPromoHint(el) {
    if (!el) return;
    el.querySelectorAll(".disclose").forEach(function (p) {
      p.innerHTML = p.innerHTML.replace(" (turn on first-transfer offers above if you are new)", "");
    });
  }

  function ensureFilters(c) {
    var show = !!(c && c.hasPromo);
    if ($("sf-payin")) {
      document.querySelectorAll("[data-payin]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-payin") === S.payIn)); });
      var pr = $("sf-promo"); if (pr) { pr.hidden = !show; pr.setAttribute("aria-pressed", String(S.promo && show)); }
      return;
    }
    var field = document.querySelector(".controls .payout-field");
    if (!field) return;
    var box = document.createElement("div");
    box.className = "extra-filters";
    box.innerHTML = '<div class="payout-field payin-field"><span class="label" id="sf-payin-label">You pay by</span><div class="payout-tabs" id="sf-payin" role="group" aria-labelledby="sf-payin-label">' +
      '<button type="button" data-payin="all" aria-pressed="' + (S.payIn === "all") + '">Any</button>' +
      '<button type="button" data-payin="bank" aria-pressed="' + (S.payIn === "bank") + '">Bank</button>' +
      '<button type="button" data-payin="card" aria-pressed="' + (S.payIn === "card") + '">Card</button></div></div>' +
      '<button type="button" class="promo-btn" id="sf-promo" aria-pressed="' + (S.promo && show) + '"' + (show ? "" : " hidden") + '>First-transfer offers</button>';
    field.parentNode.insertBefore(box, field.nextSibling);
  }

  function fixCopy(c) {
    var hasMobile = (c.allRows || c.rows).some(function (x) { return !x.stale && (x.q.payout || []).indexOf("mobile") > -1; });
    var top = c.rows.filter(function (x) { return !x.stale; })[0];
    var amt = R.money(c.amount, c.s.currency, 0).replace(/\u00a0/g, " ");
    document.querySelectorAll("details").forEach(function (d) {
      var s = d.querySelector("summary"), p = d.querySelector("p");
      if (!s || !p) return;
      var q = s.textContent;
      if (/cheapest way/i.test(q) && !c.rows.length) {
        p.textContent = "We have no online price checked for this route yet. Compare the services listed above in their apps or at a branch, using the mid-market figure as a guide. There is no ranking on this page until an online quote is checked.";
      } else if (/cheapest way/i.test(q) && top) {
        p.textContent = "For " + amt + ", " + top.p.name + " delivers the most after fees and the exchange-rate margin. The order can change with the amount: check the table of common amounts on this page. The ranking updates when you change the figure above.";
      }
      if (/receive the money|Vodafone Cash|OPay|M-Pesa|mobile money/i.test(q) && /several services pay out to mobile money/i.test(p.textContent) && !hasMobile) {
        p.textContent = "None of the services we priced on this check list a mobile-money payout. Use Bank above the ranking, or confirm on the provider's own site.";
      }
    });
    var lede = document.querySelector(".hero .lede, .hero-copy .lede");
    if (lede && /Vodafone Cash|Orange Cash|InstaPay/.test(lede.textContent) && !hasMobile) {
      lede.textContent = lede.textContent.replace(/ by Vodafone Cash, Orange Cash and InstaPay-linked wallets, bank or cash pickup/i, " by bank").replace(/Vodafone Cash, Orange Cash and InstaPay-linked wallets, /g, "");
    }
    document.querySelectorAll(".howto li").forEach(function (li) {
      if (!c.rows.length && /service at the top/i.test(li.textContent)) {
        li.innerHTML = "<strong>Compare in the app or at a branch.</strong> No service publishes an online price for this route yet, so there is no ranking to use. Open the services listed above and compare what they quote for your amount.";
      }
    });
    // The heading is written for the page's starting amount. Follow the amount the visitor typed.
    if (top && !c.target && c.amount > 0) {
      var lead = R.leaders(c.rows);
      var whoNow = lead.length > 1 ? R.names(lead) + " tie for the most" : top.p.name + " delivers the most";
      var line = whoNow + " today: " + R.money(top.gets, c.r.currency).replace(/\u00a0/g, " ") + " for " + amt + ".";
      var heroStrong = document.querySelector(".hero .lede strong");
      if (heroStrong && /today:/.test(heroStrong.textContent)) heroStrong.textContent = line;
      var summary = document.getElementById("sf-route-summary");
      if (summary) summary.textContent = "For " + amt + ", " + (lead.length > 1 ? R.names(lead) + " tie" : top.p.name + " delivers the most") + " from " + c.s.short + " to " + c.r.name + ": " + R.money(top.gets, c.r.currency).replace(/\u00a0/g, " ") + ".";
      var about = document.getElementById("sf-route-about");
      if (about) {
        // Always rewrite from the original sentence. A decimal such as 0.3% is not the end of the sentence.
        if (!about.getAttribute("data-base")) about.setAttribute("data-base", about.textContent);
        var base = about.getAttribute("data-base");
        var getsNow = R.money(top.gets, c.r.currency).replace(/\u00a0/g, " ");
        var cost = c.mid && c.s.currency !== c.r.currency ? 1 - top.gets / (c.amount * c.mid) : null;
        var costTxt = cost == null ? "" : cost < 0 ? ", slightly more than the mid-market rate gives, usually a sign of a promotional rate" : ", " + (Math.round(cost * 1000) / 10).toFixed(1) + "% less than the mid-market rate gives";
        var start = base.search(/For [A-Z]{3} |On the latest check /);
        var sentence = base.indexOf("On the latest check ") === start
          ? "On the latest check " + whoNow + " for " + amt + ", with " + getsNow + " arriving" + costTxt + "."
          : "For " + amt + ", " + whoNow + ": " + getsNow + costTxt + ".";
        if (start >= 0) {
          var rest = base.slice(start);
          var end = rest.search(/\. (?:Check |Before )/);
          if (end >= 0) about.textContent = base.slice(0, start) + sentence + rest.slice(end + 1);
        }
      }
    }
    fixAvatars();
  }

  // Lock-screen phone in the header: the family's local time and what today's best option delivers.
  var lastNotice = null;
  function renderPhone(c) {
    if (!$("sf-notif")) return;
    var h = R.homeTime(c.r.id, Date.now());
    if ($("sf-ph-city")) $("sf-ph-city").textContent = h.city;
    if ($("sf-ph-time")) $("sf-ph-time").textContent = h.time;
    if ($("sf-ph-date")) $("sf-ph-date").textContent = h.date;
    var n = R.notice(c);
    $("sf-ph-title").textContent = n.title;
    $("sf-ph-text").innerHTML = n.text;
    var cap = $("sf-ph-cap");
    if (cap) {
      cap.innerHTML = n.cap || "";
      cap.hidden = !n.cap;
      var fig = cap.parentNode;
      if (fig && fig.tagName === "FIGCAPTION") {
        fig.textContent = n.cap ? "Example notification, not a real payment. It shows what today's best option would deliver: " : "Example notification, not a real payment.";
        fig.appendChild(cap);
      }
    }
    var sig = n.title + n.text;
    if (lastNotice !== null && sig !== lastNotice) {
      var el = $("sf-notif");
      el.classList.remove("is-new");
      void el.offsetWidth;
      el.classList.add("is-new");
    }
    lastNotice = sig;
  }

  function fillReportProviders(c) {
    var sel = $("sf-rep-provider");
    if (!sel) return;
    var ids = [];
    (S.quotes[c.key] || []).forEach(function (q) { if (ids.indexOf(q.provider) === -1 && S.providers[q.provider]) ids.push(q.provider); });
    if (!ids.length) ids = Object.keys(S.providers);
    var keep = sel.value;
    sel.innerHTML = '<option value="">Choose the service you used</option>' + ids.map(function (id) { return '<option value="' + id + '">' + R.esc(S.providers[id].name) + "</option>"; }).join("");
    if (ids.indexOf(keep) > -1) sel.value = keep;
  }

  function onRouteChange() {
    var last = store.get("sf-last") || {};
    store.set("sf-last", { from: $("sf-from").value, to: $("sf-to").value, amount: parseFloat($("sf-amount").value), currency: last.currency, payout: S.payout, payIn: S.payIn, promo: S.promo });
    if (SF.from && SF.routeUrl) { location.href = routeUrl($("sf-from").value, $("sf-to").value); return; }
    var cur = sender().currency;
    if (last.currency !== cur) $("sf-amount").value = (cfg.defaultAmounts || {})[cur] || 300;
    loadReports().then(render);
  }

  function bind() {
    $("sf-from").addEventListener("change", onRouteChange);
    $("sf-to").addEventListener("change", onRouteChange);
    $("sf-amount").addEventListener("input", render);
    S.open = {};
    // Switch between "you pay" and "they need to receive": the amount carries over at today's best rate.
    var modeBtn = $("sf-mode");
    if (modeBtn) modeBtn.addEventListener("click", function () {
      var c = context(), v;
      if (S.mode === "get") { S.mode = "pay"; v = c.amount; }
      else { S.mode = "get"; var top = c.rows.filter(function (x) { return !x.stale; })[0]; v = top ? top.gets : (c.mid ? c.amount * c.mid : 0); }
      if (v > 0) $("sf-amount").value = v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v);
      render();
      $("sf-amount").focus();
    });
    document.addEventListener("click", function (e) {
      var mb = e.target.closest && e.target.closest(".more-btn");
      if (mb) {
        var id = mb.getAttribute("aria-controls"), panel = document.getElementById(id), on = mb.getAttribute("aria-expanded") !== "true";
        mb.setAttribute("aria-expanded", String(on)); if (panel) panel.hidden = !on; S.open[id] = on;
        return;
      }
      var pk = e.target.closest && e.target.closest(".pick[data-payout]");
      if (pk) { setPayout(pk.getAttribute("data-payout")); render(); return; }
      var pi = e.target.closest && e.target.closest("[data-payin]");
      if (pi) { setPayIn(pi.getAttribute("data-payin")); render(); return; }
      if (e.target.closest && e.target.closest("#sf-promo")) { S.promo = !S.promo; render(); }
    });
    var quick = $("sf-quick");
    if (quick) quick.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-amt]"); if (!btn) return;
      $("sf-amount").value = btn.getAttribute("data-amt");
      render();
    });
    document.querySelectorAll("[data-payout]").forEach(function (b) {
      b.addEventListener("click", function () { setPayout(b.getAttribute("data-payout")); render(); });
    });

    var copy = $("sf-copy");
    if (copy) copy.addEventListener("click", function () {
      var url = $("sf-wa").getAttribute("data-url");
      var done = function () { $("sf-share-msg").textContent = "Link copied."; };
      try {
        navigator.clipboard.writeText(url).then(done, function () { $("sf-share-msg").textContent = url; });
      } catch (e) { $("sf-share-msg").textContent = url; }
    });

    var rep = $("sf-report");
    if (rep) rep.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = $("sf-rep-msg");
      var provider = $("sf-rep-provider").value;
      var b = rep.querySelector('input[name="sf-rep-bucket"]:checked');
      if (!provider || !b) { msg.textContent = "Choose the service and how long it took."; return; }
      if (cfg.demo) { msg.textContent = "Reports are switched off in this preview. On the live site this is saved and shown to other senders."; return; }
      msg.textContent = "Sending…";
      var ratingEl = rep.querySelector('input[name="sf-rep-rating"]:checked');
      var commentEl = $("sf-rep-comment");
      var payload = { route: key(), provider: provider, bucket: b.value, rating: ratingEl ? parseInt(ratingEl.value, 10) : 0, comment: commentEl ? commentEl.value.trim() : "" };
      fetch(root + "api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          msg.textContent = x.ok ? (payload.comment ? "Thank you. Your comment appears here once it has been reviewed." : "Thank you. Your report helps other senders.") : (x.d && x.d.error) || "Could not save your report. Try again later.";
          if (x.ok) { rep.reset(); loadReports().then(render); }
        })
        .catch(function () { msg.textContent = "Could not save your report. Check your connection and try again."; });
    });
  }

  Promise.all([getJSON("data/corridors.json"), getJSON("data/providers.json"), getJSON("data/quotes.json"), loadMid(), getJSON("data/history.json").catch(function () { return { days: {} }; }), getJSON("data/wise-feed.json").catch(function () { return { routes: {} }; })])
    .then(function (res) {
      S.corridors = res[0];
      res[1].providers.forEach(function (p) { S.providers[p.id] = p; });
      S.quotes = res[2].quotes || {};
      S.coverage = res[2].coverage || {};
      S.quotesUpdated = res[2].updatedAt;
      S.mid = res[3];
      S.history = res[4];
      S.feed = (res[5] && res[5].routes) || {};
      S.feedTiers = (res[5] && res[5].tiers) || {};
      fillSelects();
      bind();
      return loadReports();
    })
    .then(function () {
      render();
      renderYourRoutes();
      if (new URLSearchParams(location.search).get("ref") === "share") sfEvent("share_result", { ref: "landing" });
    })
    .catch(function () {
      if (!$("sf-results").querySelector(".results")) {
        $("sf-results").innerHTML = '<div class="empty"><strong>Rates could not load.</strong><span>Check your connection and refresh the page.</span></div>';
      }
    });

})();
