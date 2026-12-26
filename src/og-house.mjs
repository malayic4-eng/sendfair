// Share pictures for house costs, rendered by Satori on the edge (see houseImage in src/og-worker.js).
// Pure element tree, no runtime imports, so scripts/test-house-card.mjs can render it locally too.
// Two layouts: one house ("A 3-bedroom house in Kenya" + total) and a country's sizes (1 to 5 bedrooms).
// Sizes: 1200×630 (link preview in WhatsApp, Facebook, X) and 1080×1920 (WhatsApp Status, Stories).
const INDIGO = "#1b2470", DEEP = "#111853", MARIGOLD = "#f6b52b", SOFT = "#c7cdf1", WHITE = "#ffffff";

const box = (style, children) => ({ type: "div", props: { style, children } });
const text = (style, value) => ({ type: "div", props: { style, children: String(value) } });

// m: { kind: "one" | "sizes", place, houseName, total, abroad, top: [[label, amount]], rows: [[house, total, abroad]],
//      note, date, story }
export function houseCard(m) {
  const story = !!m.story;
  const W = story ? 1080 : 1200, H = story ? 1920 : 630;
  const pad = story ? 84 : 60;
  const scale = story ? 1.5 : 1;
  const s = (n) => Math.round(n * scale);
  const brand = box({ display: "flex", alignItems: "center", justifyContent: "space-between" }, [
    box({ display: "flex", alignItems: "baseline", fontSize: s(34), fontWeight: 700, letterSpacing: "-0.5px" }, [
      text({}, "sendfair"),
      text({ color: MARIGOLD }, ".")
    ]),
    text({ fontSize: s(20), fontWeight: 700, letterSpacing: "2px", color: MARIGOLD }, "BUILD BACK HOME")
  ]);

  let main;
  if (m.kind === "sizes" && story) {
    const rows = (m.rows || []).map(([house, total, abroad], i) => box({
      display: "flex", alignItems: "baseline", justifyContent: "space-between",
      borderTop: i ? "1px solid rgba(199,205,241,0.25)" : "none", padding: `${s(26)}px 0`
    }, [
      text({ fontSize: s(34), color: SOFT, width: s(250) }, house),
      box({ display: "flex", flexDirection: "column", alignItems: "flex-end" }, [
        text({ fontSize: s(44), fontWeight: 700, color: i === 2 ? MARIGOLD : WHITE, letterSpacing: "-0.5px" }, total),
        abroad ? text({ fontSize: s(24), color: SOFT, marginTop: s(4) }, "about " + abroad) : text({ display: "none" }, "")
      ])
    ]));
    main = box({ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, paddingTop: s(40) }, [
      text({ fontSize: s(62), fontWeight: 700, color: WHITE, lineHeight: 1.1, marginBottom: s(36) }, `What a house costs to build in ${m.place}`),
      box({ display: "flex", flexDirection: "column" }, rows)
    ]);
  } else if (m.kind === "sizes") {
    const cols = (a, b, c, st) => box({ display: "flex", alignItems: "baseline", ...st.row }, [
      text({ width: 200, ...st.a }, a),
      text({ width: 340, textAlign: "right", ...st.b }, b),
      text({ flex: 1, textAlign: "right", ...st.c }, c)
    ]);
    const head = cols("House", "Total", "From abroad, about", { row: { paddingBottom: 6 }, a: { fontSize: 15, color: SOFT, letterSpacing: "1.5px" }, b: { fontSize: 15, color: SOFT, letterSpacing: "1.5px" }, c: { fontSize: 15, color: SOFT, letterSpacing: "1.5px" } });
    const rows = (m.rows || []).map(([house, total, abroad], i) => cols(house, total, abroad || "", {
      row: { borderTop: "1px solid rgba(199,205,241,0.25)", padding: "7px 0" },
      a: { fontSize: 25, color: SOFT },
      b: { fontSize: 30, fontWeight: 700, color: i === 2 ? MARIGOLD : WHITE, letterSpacing: "-0.5px" },
      c: { fontSize: 22, color: SOFT }
    }));
    main = box({ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, paddingTop: 14 }, [
      text({ fontSize: 38, fontWeight: 700, color: WHITE, lineHeight: 1.1, marginBottom: 14 }, `What a house costs to build in ${m.place}`),
      head,
      ...rows
    ]);
  } else {
    const top = (m.top || []).map(([label, amount]) => box({ display: "flex", justifyContent: "space-between", fontSize: s(24), color: SOFT, marginTop: s(story ? 14 : 6) }, [
      text({}, label),
      text({ color: WHITE, fontWeight: 700 }, amount)
    ]));
    main = box({ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, paddingTop: s(story ? 40 : 10) }, [
      text({ fontSize: s(story ? 54 : 44), fontWeight: 400, color: SOFT, lineHeight: 1.12 }, `${m.houseName} in ${m.place}`),
      text({ fontSize: Math.min(s(story ? 108 : 92), Math.floor((W - 2 * pad) / (String(m.total).length * 0.64))), fontWeight: 700, color: MARIGOLD, lineHeight: 1.04, letterSpacing: "-2px", marginTop: s(story ? 22 : 12) }, m.total),
      m.abroad ? text({ fontSize: s(30), fontWeight: 500, color: WHITE, marginTop: s(story ? 14 : 8) }, m.abroad) : text({ display: "none" }, ""),
      top.length && story ? box({ display: "flex", flexDirection: "column", marginTop: s(40), paddingTop: s(18), borderTop: "1px solid rgba(199,205,241,0.35)" }, [
        text({ fontSize: s(20), fontWeight: 700, letterSpacing: "2px", color: MARIGOLD }, "WHERE THE MONEY GOES"),
        ...top
      ]) : text({ display: "none" }, "")
    ]);
  }

  return box(
    {
      width: W, height: H, display: "flex", flexDirection: "column", justifyContent: "space-between",
      background: `linear-gradient(160deg, ${DEEP} 0%, ${INDIGO} 62%, #24308f 100%)`,
      padding: pad, fontFamily: "Figtree", color: WHITE, boxSizing: "border-box"
    },
    [
      brand,
      main,
      box({ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderTop: "1px solid rgba(199,205,241,0.35)", paddingTop: s(story ? 24 : 16) }, [
        box({ display: "flex", flexDirection: "column", maxWidth: story ? 680 : 860 }, [
          text({ fontSize: s(20), color: SOFT }, m.note || "Materials, labour and the permit, line by line. Land and the contractor's fee are not included."),
          text({ fontSize: s(20), color: SOFT, marginTop: s(6) }, `Prices checked ${m.date}`)
        ]),
        text({ fontSize: s(24), fontWeight: 700, color: WHITE }, "sendfair.africa")
      ])
    ]
  );
}

const fmt = (n, cur) => cur + " " + Math.round(n).toLocaleString("en");
// "Plot" is the wall, gate and septic tank on the plot, not the land itself.
const GROUP = { Plot: "Wall, gate and septic tank" };
const groupName = (g) => GROUP[g] || g;
const SYM = { GBP: "£", USD: "$", EUR: "€" };
function abroadLine(x, cur) {
  // Pound and dollar for most countries; leave out the country's own currency (Zimbabwe prices in USD).
  return ["GBP", "USD"].filter((c) => c !== cur && x[c.toLowerCase()] > 0).map((c) => "about " + SYM[c] + Math.round(x[c.toLowerCase()]).toLocaleString("en")).join(" · ").replace(" · about ", " · ");
}
export function shortDate(iso) {
  const d = new Date(String(iso || "") + (String(iso || "").length === 10 ? "T00:00:00Z" : ""));
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// Model for the standard houses in data/house-cards.json. params: { c, b, city, story }. null = no such house.
export function houseModel(cards, params) {
  const c = cards && cards.countries && cards.countries[params.c];
  if (!c) return null;
  const city = params.city ? c.cities && c.cities[params.city] : null;
  if (params.city && !city) return null;
  const sizes = (city && city.sizes) || c.sizes;
  const place = city ? `${city.name}, ${c.name}` : c.name;
  const note = c.converted
    ? "Fewer local prices so far: some lines use guide prices. Land and the contractor's fee are not included."
    : "Materials, labour and the permit, line by line. Land and the contractor's fee are not included.";
  const date = shortDate(cards.pricesUpdated);
  if (!params.b) {
    const rows = ["1", "2", "3", "4", "5"].filter((id) => sizes[id]).map((id) => [`${id}-bedroom`, fmt(sizes[id].total, c.currency), abroadLine(sizes[id], c.currency).replace(/^about /, "")]);
    return rows.length ? { kind: "sizes", place, rows, note, date, story: !!params.story } : null;
  }
  const x = sizes[params.b];
  if (!x) return null;
  return {
    kind: "one", place, houseName: `A ${params.b}-bedroom house`, total: fmt(x.total, c.currency),
    abroad: abroadLine(x, c.currency), top: (x.top || []).map(([g, v]) => [groupName(g), fmt(v, c.currency)]), note, date, story: !!params.story
  };
}

// Model for a saved plan (KV "plan:<id>", made by /api/plan). rates: mid-market rates per USD.
export function planModel(plan, rates, story) {
  const r = plan && plan.receipt;
  if (!r || !(r.total > 0) || !r.currency) return null;
  const conv = {};
  for (const k of ["GBP", "USD"]) if (rates && rates[r.currency] > 0 && rates[k] > 0) conv[k.toLowerCase()] = Math.round(r.total / rates[r.currency] * rates[k] / 10) * 10;
  const top = (r.stages || []).filter((g) => g.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 3).map((g) => [groupName(g.group), fmt(g.cost, r.currency)]);
  return {
    kind: "one", place: (r.citySlug && r.city ? r.city + ", " : "") + String(r.countryName || ""), houseName: `A ${String(r.houseName || "")} house`.replace("  ", " "),
    total: fmt(r.total, r.currency), abroad: abroadLine(conv, r.currency), top,
    note: "A saved SendFair receipt: materials, labour and the permit, line by line. Land and the contractor's fee are not included.",
    date: shortDate(String(r.updated || "").slice(0, 10)), story: !!story
  };
}
