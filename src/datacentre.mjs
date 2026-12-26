// Visitor network check for the visit counter (owner's ask, 26 Dec 2026).
// Google Analytics was counting Facebook's link-preview robots (Meta data centres in Prineville,
// Lulea, Altoona, Fort Worth, Forest City, Dublin), cloud servers (Boardman, The Dalles, Shanghai)
// and other scrapers as visitors. Real people browse from home, mobile and office networks, so a
// visit from a data-centre network is not counted. GET /api/where answers the visitor's country and
// whether their network is a data centre; src/app.js reads it before loading Google Analytics.
//
// Only hosting and cloud networks are listed. Not listed on purpose: Cloudflare (13335, its WARP app
// and iCloud Private Relay carry real people), Akamai and Fastly (iCloud Private Relay too), and
// mobile or home internet providers.
export const DATACENTRE_ASNS = new Set([
  // Meta (Facebook, Instagram, WhatsApp link previews)
  32934, 63293,
  // Amazon Web Services
  16509, 14618, 8987,
  // Google, Google Cloud
  15169, 396982, 19527, 36040, 36384, 43515,
  // Microsoft, Azure
  8075, 8068, 8069, 8070, 8071, 8072, 8073, 8074,
  // Oracle Cloud
  31898,
  // Alibaba, Tencent, Huawei Cloud, Baidu
  45102, 37963, 45090, 132203, 136907, 55990, 38365,
  // Hetzner, OVH, DigitalOcean, Linode/Akamai Cloud, Vultr, Contabo, Scaleway, Leaseweb, IONOS
  24940, 16276, 14061, 63949, 20473, 51167, 40021, 12876, 60781, 28753, 16265, 8560,
  // M247, Datacamp/CDN77, Psychz, QuadraNet, Hostinger, Hivelocity, ColoCrossing, Zenlayer
  // (M247 and Datacamp also carry paid VPN services, so a visitor on such a VPN isn't counted either)
  9009, 60068, 40676, 8100, 47583, 29802, 36352, 21859,
]);

export function isDatacentre(asn) {
  const n = Number(asn);
  return Number.isInteger(n) && DATACENTRE_ASNS.has(n);
}

// { cc: "KE", dc: false }. cf is request.cf (absent in local tests, then cc is "" and dc false).
export function whereInfo(cf) {
  const c = cf || {};
  const cc = /^[A-Z]{2}$/.test(String(c.country || "")) ? String(c.country) : "";
  return { cc, dc: isDatacentre(c.asn) };
}

export function whereResponse(request) {
  return new Response(JSON.stringify(whereInfo(request.cf)), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
