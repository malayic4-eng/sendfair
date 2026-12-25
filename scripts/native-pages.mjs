// Native French, Kiswahili and Arabic pages for the homepage and the two core tools.
export function writeNativePages(c) {
  const { page, write, link, esc, plain, R, BC, buildCosts, midmarket, corridors, config, site, urls, buildWidget, BUILD_DATE, HOUSE_CONVERTED, routeContext, dateLong } = c;
  const rates = midmarket.rates || {};
  const countries = Object.keys(buildCosts.countries);
  const houses = buildCosts.houses || [];
  const defH = Math.max(0, houses.findIndex((h) => h.id === "3"));

  // Country, sending-country and month names in the page's own language (25 Dec 2026: the French and
  // Arabic homepages showed these in English).
  const NAMES = {
    fr: { nigeria: "Nigeria", ghana: "Ghana", kenya: "Kenya", uganda: "Ouganda", zambia: "Zambie", zimbabwe: "Zimbabwe", egypt: "Égypte", morocco: "Maroc", senegal: "Sénégal", ivorycoast: "Côte d'Ivoire", mali: "Mali", cameroon: "Cameroun", ethiopia: "Éthiopie", southafrica: "Afrique du Sud", tanzania: "Tanzanie", drc: "RD Congo", rwanda: "Rwanda",
      us: "États-Unis", uk: "Royaume-Uni", canada: "Canada", australia: "Australie", europe: "Europe" },
    ar: { nigeria: "نيجيريا", ghana: "غانا", kenya: "كينيا", uganda: "أوغندا", zambia: "زامبيا", zimbabwe: "زيمبابوي", egypt: "مصر", morocco: "المغرب", senegal: "السنغال", ivorycoast: "ساحل العاج", mali: "مالي", cameroon: "الكاميرون", ethiopia: "إثيوبيا", southafrica: "جنوب أفريقيا", tanzania: "تنزانيا", drc: "الكونغو الديمقراطية", rwanda: "رواندا",
      us: "الولايات المتحدة", uk: "المملكة المتحدة", canada: "كندا", australia: "أستراليا", europe: "أوروبا" }
  };
  const MONTHS = {
    fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    sw: ["Januari", "Februari", "Machi", "Aprili", "Mei", "Juni", "Julai", "Agosti", "Septemba", "Oktoba", "Novemba", "Desemba"],
    ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
  };
  const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dateIn = (lang, d) => String(d).replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/, (m) => (MONTHS[lang] || EN_MONTHS)[EN_MONTHS.indexOf(m)]);
  const nameIn = (lang, id, fallback) => (NAMES[lang] && NAMES[lang][id]) || fallback;
  const copy = {
    fr: {
      prefixHome: "../", prefixTool: "../../", prefixCountry: "../../../",
      h1: "Combien coûtera la maison au pays ?",
      kicker: "Pour les Africains vivant à l'étranger",
      h1Parts: ["Construire au pays.", "Envoyer de l'argent au pays.", "Rentrer au pays."],
      tagline: "Voyez ce que votre maison devrait vraiment coûter, envoyez l'argent pour qu'il en arrive plus à votre famille, et trouvez un vol pour rentrer.",
      cardNote: `Prix locaux mis à jour le ${dateIn("fr", BUILD_DATE)}. Le terrain et la marge de l'entrepreneur ne sont pas inclus.`,
      lede: `Chiffrez une maison dans ${countries.length} pays africains avant d'envoyer l'argent : blocs, ciment, toiture, finitions, main-d'œuvre et permis, aux prix locaux mis à jour le ${dateIn("fr", BUILD_DATE)}. Le terrain et la marge de l'entrepreneur ne sont pas inclus.`,
      where: "Où construisez-vous ?", size: "Taille de la maison", go: "Voir chaque ligne",
      thin: "Moins de prix locaux pour l'instant", all: "Toutes les maisons",
      sendH: "Vous envoyez l'argent ? Comparez ce qui arrive",
      sendLede: "Les services sont classés selon le montant reçu après les frais et la marge de change.",
      from: "Envoi depuis", to: "Envoi vers", amount: "Montant", compare: "Comparer",
      gulf: "SendFair compare aujourd'hui les envois depuis le Royaume-Uni, les États-Unis, le Canada, l'Australie et l'Europe. Les routes du Golfe ne sont pas encore classées.",
      trustH: "Qui publie ces chiffres",
      trust: [
        ["Depuis Nairobi", `${config.legalName || "Continental Flow Ltd"}, fondé par ${config.founderName || "Dr Simiyu Malayi"}. Aucun prestataire ne possède le classement.`],
        ["Prix datés", `Prix de maison mis à jour le ${dateIn("fr", BUILD_DATE)}. Chaque devis de transfert montre l'heure du contrôle.`],
        ["Classé selon ce qui arrive", "Le service qui remet le plus d'argent arrive en premier. Les commissions ne changent pas l'ordre."],
        ["Corrections", "Si un chiffre ne correspond pas, envoyez la route, le montant et une capture depuis la page Contact."]
      ],
      calcH: "Calculateur du coût d'une maison",
      calcLede: "Choisissez le pays et la taille. Le total comprend les matériaux, les jours de métier et le permis publié. Le terrain et la marge de l'entrepreneur ne sont pas inclus.",
      sendHub: "Envoyer de l'argent en Afrique",
      sendHubLede: "Comparez ce qui arrive, pays par pays. Les pages de route restent en anglais lorsque la page native n'existe pas encore.",
      titleHome: "Construire, envoyer de l'argent, rentrer au pays",
      titleCalc: "Calculateur du coût d'une maison en Afrique",
      titleSend: "Envoyer de l'argent en Afrique",
      retH: "Continuez votre maison", retGo: "Ouvrir le reçu", retNote: "Revenez quand le constructeur envoie un nouveau devis."
    },
    sw: {
      prefixHome: "../", prefixTool: "../../", prefixCountry: "../../../",
      h1: "Itagharimu kiasi gani kujenga nyumba nyumbani?",
      kicker: "Kwa Waafrika wanaoishi ughaibuni",
      h1Parts: ["Jenga nyumbani.", "Tuma pesa nyumbani.", "Safiri nyumbani."],
      tagline: "Ona nyumba yako inapaswa kugharimu kiasi gani hasa, tuma pesa ili zaidi zifike kwa familia yako, na utafute ndege ya kurudi nyumbani.",
      cardNote: `Bei za mahali zimesasishwa ${dateIn("sw", BUILD_DATE)}. Ardhi na ada ya mkandarasi hazimo.`,
      lede: `Piga bei ya nyumba katika nchi ${countries.length} za Afrika kabla ya kutuma pesa: matofali, saruji, paa, umaliziaji, kazi na kibali, kwa bei za mahali zilizosasishwa ${dateIn("sw", BUILD_DATE)}. Ardhi na ada ya mkandarasi hazimo.`,
      where: "Unajenga wapi?", size: "Ukubwa wa nyumba", go: "Ona kila mstari wa gharama",
      thin: "Bei chache za mahali kwa sasa", all: "Nyumba zote",
      sendH: "Unatuma pesa nyumbani? Linganisha kinachofika",
      sendLede: "Huduma zinapangwa kwa kiasi kinachomfikia mpokeaji baada ya ada na tofauti ya kiwango.",
      from: "Kutoka", to: "Kwenda", amount: "Kiasi", compare: "Linganisha",
      gulf: "SendFair inalinganisha sasa utumaji kutoka Uingereza, Marekani, Kanada, Australia na Ulaya. Njia za Ghuba bado hazijapangwa.",
      trustH: "Nani anachapisha takwimu hizi",
      trust: [
        ["Kutoka Nairobi", `${config.legalName || "Continental Flow Ltd"}, iliyoanzishwa na ${config.founderName || "Dr Simiyu Malayi"}. Hakuna mtoa huduma anayemiliki upangaji.`],
        ["Bei zenye tarehe", `Bei za nyumba zimesasishwa ${dateIn("sw", BUILD_DATE)}. Kila nukuu ya uhamisho inaonyesha saa iliyokaguliwa.`],
        ["Imepangwa kwa kinachofika", "Huduma inayofikisha pesa nyingi zaidi iko juu. Kamisheni hazibadilishi mpangilio."],
        ["Masahihisho", "Ikiwa takwimu hailingani, tuma njia, kiasi na picha ya skrini kupitia ukurasa wa Mawasiliano."]
      ],
      calcH: "Kikokotoo cha gharama ya kujenga nyumba",
      calcLede: "Chagua nchi na ukubwa. Jumla ni vifaa, siku za kazi na kibali kilichochapishwa. Ardhi na ada ya mkandarasi hazimo.",
      sendHub: "Tuma pesa Afrika",
      sendHubLede: "Linganisha kinachofika, nchi kwa nchi.",
      titleHome: "Jenga, tuma pesa, safiri nyumbani",
      titleCalc: "Kikokotoo cha gharama ya nyumba Afrika",
      titleSend: "Tuma pesa Afrika",
      retH: "Endelea na nyumba yako", retGo: "Fungua risiti", retNote: "Rudi wakati fundi anapotuma bei mpya."
    },
    ar: {
      prefixHome: "../", prefixTool: "../../", prefixCountry: "../../../",
      h1: "كم سيكلف بناء بيتك في الوطن؟",
      kicker: "للأفارقة المقيمين في الخارج",
      h1Parts: ["ابنِ في الوطن.", "أرسل المال إلى الوطن.", "سافر إلى الوطن."],
      tagline: "اعرف كم يجب أن يكلف بيتك فعلاً، وأرسل المال بحيث يصل أكثر منه إلى عائلتك، وابحث عن رحلة إلى الوطن.",
      cardNote: `أسعار محلية حُدّثت في ${dateIn("ar", BUILD_DATE)}. الأرض وأتعاب المقاول غير مشمولة.`,
      lede: `سعّر بيتاً في ${countries.length} دولة أفريقية قبل أن ترسل المال: الطوب والإسمنت والسقف والتشطيب والعمالة ورخصة البناء، بأسعار محلية حُدّثت في ${dateIn("ar", BUILD_DATE)}. الأرض وأتعاب المقاول غير مشمولة.`,
      where: "أين تبني؟", size: "حجم البيت", go: "اعرض كل بنود التكلفة",
      thin: "أسعار محلية أقل حتى الآن", all: "كل البيوت",
      sendH: "هل ترسل المال إلى الوطن؟ قارن ما يصل",
      sendLede: "نرتّب خدمات التحويل حسب المبلغ الذي يصل بعد الرسوم وهامش سعر الصرف.",
      from: "الإرسال من", to: "الإرسال إلى", amount: "المبلغ", compare: "قارن",
      gulf: "تقارن SendFair حالياً التحويلات من المملكة المتحدة والولايات المتحدة وكندا وأستراليا وأوروبا. مسارات الخليج غير مرتّبة بعد.",
      trustH: "من ينشر هذه الأرقام",
      trust: [
        ["من نيروبي", `${config.legalName || "Continental Flow Ltd"}، أسسها ${config.founderName || "Dr Simiyu Malayi"}. لا تملك أي شركة تحويل الترتيب.`],
        ["أسعار مؤرخة", `حُدّثت أسعار البيوت في ${dateIn("ar", BUILD_DATE)}. كل عرض تحويل يظهر وقت التحقق.`],
        ["الترتيب حسب ما يصل", "الخدمة التي توصل أكبر مبلغ تأتي أولاً. العمولات لا تغيّر الترتيب."],
        ["التصحيحات", "إذا لم يطابق رقم ما تراه، أرسل المسار والمبلغ ولقطة شاشة من صفحة الاتصال."]
      ],
      calcH: "حاسبة تكلفة بناء بيت",
      calcLede: "اختر الدولة والحجم. المجموع هو المواد وأيام الحرفة والرخصة المنشورة. الأرض وأتعاب المقاول غير مشمولة.",
      sendHub: "أرسل مالاً إلى أفريقيا",
      sendHubLede: "قارن ما يصل، دولة بدولة.",
      titleHome: "تكلفة البناء وتحويل المال ورحلات العودة إلى الوطن",
      titleCalc: "حاسبة تكلفة بناء بيت في أفريقيا",
      titleSend: "أرسل مالاً إلى أفريقيا",
      retH: "تابع بيتك", retGo: "افتح القائمة", retNote: "عد عندما يرسل البنّاء عرضاً جديداً."
    }
  };

  const houseBits = (id) => {
    const est = houses.map((h) => BC.estimate(buildCosts, id, h.m2, 1, rates));
    if (!est.every((e) => e && e.total > 0)) return null;
    return { n: buildCosts.countries[id].name, t: est.map((e) => plain(R.money(e.total, e.currency))), thin: HOUSE_CONVERTED.has(id) };
  };
  const FAQ = {
    fr: [["SendFair construit-il la maison ou envoie-t-il l'argent ?", "Non. SendFair chiffre une maison ligne par ligne et compare les services de transfert selon le montant qui arrive. Nous ne construisons pas, et nous n'envoyons, ne gardons ni ne changeons d'argent."],
      ["Que comprend le prix de la maison ?", "Les matériaux, les jours de métier et le permis publié, avec une finition standard. Le terrain et la marge de l'entrepreneur ne sont pas inclus."],
      ["Les commissions changent-elles le classement ?", "Non. Le service qui remet le plus d'argent arrive en premier."]],
    ar: [["هل تبني SendFair البيت أو ترسل المال؟", "لا. تسعّر SendFair البيت بنداً بنداً وتقارن خدمات التحويل حسب المبلغ الذي يصل. نحن لا نبني، ولا نرسل المال ولا نحتفظ به ولا نصرفه."],
      ["ماذا يشمل سعر البيت؟", "المواد وأيام العمل ورخصة البناء المنشورة، بتشطيب عادي. الأرض وأتعاب المقاول غير مشمولة."],
      ["هل تغيّر العمولات الترتيب؟", "لا. الخدمة التي توصل أكبر مبلغ تأتي أولاً."]]
  };

  for (const lang of ["fr", "sw", "ar"]) {
    const L = copy[lang];
    const data = Object.fromEntries(countries.map((id) => [id, houseBits(id)]).filter(([, v]) => v).map(([id, v]) => [id, { ...v, n: nameIn(lang, id, v.n) }]));
    const coll = lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en";
    const def = data.kenya ? "kenya" : Object.keys(data)[0];
    const d0 = data[def];
    const alts = [{ lang: "en", href: `${site}/` }, { lang: "fr", href: `${site}/fr/` }, { lang: "sw", href: `${site}/sw/` }, { lang: "ar", href: `${site}/ar/` }, { lang: "x-default", href: `${site}/` }];
    const sorted = Object.keys(data).sort((a, b) => data[a].n.localeCompare(data[b].n, coll));
    const opt = (id) => `<option value="${id}"${id === def ? " selected" : ""}>${esc(data[id].n)}</option>`;
    const thinIds = sorted.filter((id) => data[id].thin);
    const options = sorted.filter((id) => !data[id].thin).map(opt).join("") + (thinIds.length ? `<optgroup label="${esc(L.thin)}">${thinIds.map(opt).join("")}</optgroup>` : "");
    const cards = sorted.map((id) => {
      const e = BC.estimate(buildCosts, id, 110, 1, rates);
      return `<li><a class="cg-card" href="${link(L.prefixHome, `${lang}/cost-to-build/${id}/`)}"><span class="cg-name">${esc(data[id].n)}${data[id].thin ? " *" : ""}</span><strong class="num">${esc(plain(R.money(e.total, e.currency)))}</strong></a></li>`;
    }).join("");
    const homeCtx = routeContext(corridors.senders.find((s) => s.id === "uk") || corridors.senders[0], corridors.receivers.find((r) => r.id === "kenya") || corridors.receivers[0], L.prefixHome, config.defaultAmounts.GBP);
    const fresh = homeCtx.rows.filter((x) => !x.stale).slice(0, 3);
    const routes = {};
    for (const s of corridors.senders) for (const r of corridors.receivers) {
      const nativeSend = lang === "fr" && ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda", "morocco"].includes(r.id)
        ? `fr/send-money/${s.id}-to-${r.id}/`
        : lang === "sw" && ["kenya", "tanzania", "uganda"].includes(r.id)
          ? `sw/tuma-pesa/${r.id}/`
          : lang === "ar"
            ? `ar/send-money-to/${r.id}/`
            : `send-money/${s.id}-to-${r.id}/`;
      routes[`${s.id}-${r.id}`] = link(L.prefixHome, nativeSend);
    }
    write(`${lang}/index.html`, page({
      prefix: L.prefixHome, canonical: `${lang}/`, lang, rank: false, og: "home", bodyClass: "home-page", alternates: alts,
      title: `${L.titleHome} · ${config.siteName}`,
      description: L.lede,
      body: `<section class="hero house-hero"><div class="wrap hero-grid">
<div class="hero-copy"><p class="hero-kicker">${esc(L.kicker)}</p><h1 class="h1-three">${L.h1Parts.map((x) => `<span>${esc(x)}</span>`).join(" ")}</h1><p class="lede">${esc(L.tagline)}</p></div>
<div class="hero-side"><div class="quick-house" id="sf-qh">
<label for="sf-qh-country">${esc(L.where)}</label>
<select id="sf-qh-country">${options}</select>
<div class="size-picks" id="sf-qh-size" role="group" aria-label="${esc(L.size)}">${houses.map((h, i) => `<button type="button" data-i="${i}" data-size="${h.id}" aria-pressed="${i === defH}">${h.id}<span>${h.m2} m²</span></button>`).join("")}</div>
<p class="qh-out" aria-live="polite"><span class="k" id="sf-qh-k">${esc(d0.n)}</span><strong class="num" id="sf-qh-total">${esc(d0.t[defH])}</strong></p>
<a class="btn" id="sf-qh-go" href="${link(L.prefixHome, `${lang}/cost-to-build/${def}/`)}">${esc(L.go)}</a>
<p class="qh-more">${esc(L.cardNote)}</p>
</div>
<script>(function(){var D=${JSON.stringify(data).replace(/</g, "\\u003c")},R=${JSON.stringify(link(L.prefixHome, `${lang}/cost-to-build/`))},H=${JSON.stringify(houses.map((h) => h.id))};var c=document.getElementById("sf-qh-country"),g=document.getElementById("sf-qh-size"),i=${defH};if(!c||!g)return;try{var mem=JSON.parse(localStorage.getItem("sf-house")||"null");if(mem&&D[mem.country]){c.value=mem.country;if(mem.size>=0&&mem.size<H.length)i=+mem.size;}}catch(e){}
function draw(){var d=D[c.value];if(!d)return;document.getElementById("sf-qh-total").textContent=d.t[i];document.getElementById("sf-qh-k").textContent=d.n;document.getElementById("sf-qh-go").href=R+c.value+"/"+(H[i]==="3"?"":"?size="+H[i]);try{var prev={};try{prev=JSON.parse(localStorage.getItem("sf-house")||"null")||{};}catch(err){}localStorage.setItem("sf-house",JSON.stringify({country:c.value,size:i,total:d.t[i],name:d.n,seen:prev.seen||Date.now()}));}catch(e){}}
c.addEventListener("change",draw);g.addEventListener("click",function(e){var b=e.target.closest("[data-i]");if(!b)return;i=+b.getAttribute("data-i");g.querySelectorAll("[data-i]").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});draw();});draw();})();</script>
</div></div></section>
<section class="block" id="sf-return-house" hidden><div class="wrap"><div class="return-house"><div><strong>${esc(L.retH)}</strong><p class="note" id="sf-return-house-txt"></p></div><a class="btn" id="sf-return-house-go" href="${link(L.prefixHome, `${lang}/cost-to-build/`)}">${esc(L.retGo)}</a></div></div></section>
<script>(function(){try{var m=JSON.parse(localStorage.getItem("sf-house")||"null");if(!m||!m.country||!m.seen||Date.now()-m.seen<60000)return;var box=document.getElementById("sf-return-house");var t=document.getElementById("sf-return-house-txt");var a=document.getElementById("sf-return-house-go");if(!box||!t||!a)return;t.textContent=(m.name||m.country)+" · "+(m.total||"")+". ${L.retNote.replace(/'/g, "\\'")}";a.href=${JSON.stringify(link(L.prefixHome, `${lang}/cost-to-build/`))}+m.country+"/";box.hidden=false;}catch(e){}})();</script>
<section class="block" id="build-home"><div class="wrap"><div class="section-head"><h2>${esc(L.all)}</h2></div><ul class="country-grid">${cards}</ul>${thinIds.length ? `<p class="note">* ${esc(L.thin)}</p>` : ""}</div></section>
<section class="block money-mini" id="send-money"><div class="wrap">
<div class="section-head"><h2>${esc(L.sendH)}</h2><p class="lede">${esc(L.sendLede)}</p></div>
${fresh.length ? `<ol class="mm-top">${fresh.map((x) => `<li><span>${esc(x.p.name)}</span><strong class="num">${esc(plain(R.money(x.gets, homeCtx.r.currency)))}</strong></li>`).join("")}</ol>` : ""}
<form class="mm-form" id="sf-mm" action="${link(L.prefixHome, lang === "sw" ? "sw/tuma-pesa/kenya/" : lang === "ar" ? "ar/send-money-to/" : "fr/send-money-to/")}" method="get">
<label>${esc(L.from)} <select id="sf-mm-from">${corridors.senders.map((s) => `<option value="${s.id}"${s.id === "uk" ? " selected" : ""}>${esc(nameIn(lang, s.id, s.label))}</option>`).join("")}</select></label>
<label>${esc(L.to)} <select id="sf-mm-to">${corridors.receivers.map((r) => `<option value="${r.id}"${r.id === "kenya" ? " selected" : ""}>${esc(nameIn(lang, r.id, r.name))}</option>`).join("")}</select></label>
<label>${esc(L.amount)} <input id="sf-mm-amount" type="number" inputmode="decimal" min="1" step="any" value="${esc(String(homeCtx.amount))}"></label>
<button class="btn" type="submit">${esc(L.compare)}</button>
</form>
<p class="note">${esc(L.gulf)}</p>
<script>(function(){var f=document.getElementById("sf-mm"),R=${JSON.stringify(routes)};if(!f)return;var from=document.getElementById("sf-mm-from"),to=document.getElementById("sf-mm-to"),amt=document.getElementById("sf-mm-amount");
try{var mem=JSON.parse(localStorage.getItem("sf-send")||"null");if(mem){if(mem.from)from.value=mem.from;if(mem.to)to.value=mem.to;if(mem.amount>0)amt.value=mem.amount;}}catch(e){}
f.addEventListener("submit",function(e){var k=from.value+"-"+to.value;if(R[k]){e.preventDefault();try{localStorage.setItem("sf-send",JSON.stringify({from:from.value,to:to.value,amount:parseFloat(amt.value)||250}));}catch(err){}var n=parseFloat(amt.value);location.href=R[k]+(n>0?"?amount="+encodeURIComponent(n):"");}});})();</script>
</div></section>
<section class="block"><div class="wrap"><div class="section-head"><h2>${esc(L.trustH)}</h2></div><ul class="trust-strip">${L.trust.map(([h, t]) => `<li><strong>${esc(h)}</strong>${esc(t)}</li>`).join("")}</ul></div></section>${FAQ[lang] ? `
<section class="block"><div class="wrap"><div class="section-head"><h2>${lang === "fr" ? "Questions" : "أسئلة"}</h2></div><div class="faq">${FAQ[lang].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></div></section>` : ""}`
    }));
    urls.push(`${lang}/`);

    write(`${lang}/cost-to-build/index.html`, page({
      prefix: L.prefixTool, canonical: `${lang}/cost-to-build/`, lang, buildPage: true, rank: false, og: "home",
      alternates: [{ lang: "en", href: `${site}/cost-to-build/` }, { lang, href: `${site}/${lang}/cost-to-build/` }, { lang: "x-default", href: `${site}/cost-to-build/` }],
      title: `${L.titleCalc} · ${config.siteName}`, description: L.calcLede,
      body: `<section class="block page"><div class="wrap"><div class="prose wide"><h1>${esc(L.calcH)}</h1><p class="lede">${esc(L.calcLede)}</p>${buildWidget(L.prefixTool, "kenya", lang)}<ul class="route-links">${countries.map((id) => `<li><a href="${link(L.prefixTool, `${lang}/cost-to-build/${id}/`)}">${esc(buildCosts.countries[id].name)}</a></li>`).join("")}</ul></div></div></section>`
    }));
    urls.push(`${lang}/cost-to-build/`);

    for (const id of countries) {
      if (lang === "fr" && ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda"].includes(id)) continue;
      const rel = `${lang}/cost-to-build/${id}/`;
      const en = `cost-to-build/${id}/`;
      write(rel + "index.html", page({
        prefix: L.prefixCountry, canonical: rel, lang, buildPage: true, rank: false, og: "home",
        alternates: [{ lang: "en", href: `${site}/${en}` }, { lang, href: `${site}/${rel}` }, { lang: "x-default", href: `${site}/${en}` }],
        title: `${L.calcH}: ${buildCosts.countries[id].name} · ${config.siteName}`,
        description: `${L.calcH}: ${buildCosts.countries[id].name}. ${L.calcLede}`,
        body: `<section class="block page"><div class="wrap"><div class="prose wide"><h1>${esc(L.calcH)}: ${esc(buildCosts.countries[id].name)}</h1><p class="lede">${esc(L.calcLede)}</p>${buildWidget(L.prefixCountry, id, lang)}<p><a href="${link(L.prefixCountry, en)}">English</a></p></div></div></section>`
      }));
      urls.push(rel);
    }

    if (lang !== "sw") {
      write(`${lang}/send-money-to/index.html`, page({
        prefix: L.prefixTool, canonical: `${lang}/send-money-to/`, lang, rank: false, og: "money",
        title: `${L.titleSend} · ${config.siteName}`, description: L.sendHubLede,
        body: `<section class="block page"><div class="wrap"><article class="prose wide"><h1>${esc(L.sendHub)}</h1><p class="lede">${esc(L.sendHubLede)}</p><ul class="route-links">${corridors.receivers.map((r) => `<li><a href="${link(L.prefixTool, `${lang}/send-money-to/${r.id}/`)}">${esc(r.name)}</a></li>`).join("")}</ul></article></div></section>`
      }));
      urls.push(`${lang}/send-money-to/`);
    }

    if (lang === "ar" || lang === "fr") {
      for (const r of corridors.receivers) {
        if (lang === "fr" && ["senegal", "ivorycoast", "mali", "cameroon", "drc", "rwanda", "morocco"].includes(r.id)) continue;
        const rel = `${lang}/send-money-to/${r.id}/`;
        const lines = corridors.senders.map((s) => {
          const ctx = routeContext(s, r, L.prefixCountry, config.defaultAmounts[s.currency]);
          return { s, ctx, top: ctx.rows.find((x) => !x.stale) };
        });
        const rows = lines.map((l) => `<tr><th scope="row">${esc(l.s.name)}</th><td class="num">${l.top ? esc(plain(R.money(l.top.gets, r.currency))) : "–"}</td><td>${l.top ? esc(l.top.p.name) : "–"}</td><td><a href="${link(L.prefixCountry, `send-money/${l.s.id}-to-${r.id}/`)}">${lang === "ar" ? "قارن" : "Comparer"}</a></td></tr>`).join("");
        write(rel + "index.html", page({
          prefix: L.prefixCountry, canonical: rel, lang, rank: false, og: "money",
          alternates: [{ lang: "en", href: `${site}/send-money-to/${r.id}/` }, { lang, href: `${site}/${rel}` }, { lang: "x-default", href: `${site}/send-money-to/${r.id}/` }],
          title: `${L.titleSend}: ${r.name} · ${config.siteName}`,
          description: `${L.titleSend}: ${r.name}. ${L.sendHubLede}`,
          body: `<section class="block page"><div class="wrap"><article class="prose wide"><h1>${esc(L.sendHub)}: ${esc(r.name)}</h1><p class="lede">${esc(L.sendHubLede)} ${esc(dateLong)}</p><div class="table-wrap"><table class="rates-table"><thead><tr><th>${lang === "ar" ? "من" : "Depuis"}</th><th>${lang === "ar" ? "ما يصل" : "Ce qui arrive"}</th><th>${lang === "ar" ? "الخدمة" : "Service"}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p><a href="${link(L.prefixCountry, `send-money-to/${r.id}/`)}">English</a></p></article></div></section>`
        }));
        urls.push(rel);
      }
    }
  }
}
