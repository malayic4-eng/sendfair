// Where a missing old page should send visitors (see src/worker.js goneRedirect).
// opts.questions = data/questions.json, so an old /questions/<slug>/ page goes to its route or house page.
export function goneTarget(path, opts = {}) {
  let m = path.match(/^\/compare\/[^/]+\/([a-z]+)-to-([a-z]+)\/?$/);
  if (m) return [`/send-money/${m[1]}-to-${m[2]}/`, `/send-money-to/${m[2]}/`, "/send-money-to/"];
  // Head-to-head pages (/compare/<a>-vs-<b>/), no longer built since 23 Dec 2026: the first provider's review.
  m = path.match(/^\/compare\/([a-z0-9]+)-vs-[a-z0-9]+\/?$/);
  if (m) return [`/providers/${m[1]}/`, "/send-money-to/"];
  // Amount pages (/send-money/<route>/<amount>/), no longer built since 23 Dec 2026: the route page with that amount.
  m = path.match(/^\/send-money\/([a-z]+-to-[a-z]+)\/(\d+)\/?$/);
  if (m) return [`/send-money/${m[1]}/?amount=${m[2]}`, "/send-money-to/"];
  // Monthly "best way to send" guides, no longer built since 23 Dec 2026: the route page.
  m = path.match(/^\/guides\/best-way-to-send-money\/([a-z]+)-to-([a-z]+)\/?$/);
  if (m) return [`/send-money/${m[1]}-to-${m[2]}/`, `/send-money-to/${m[2]}/`, "/guides/"];
  if (/^\/guides\/best-way-to-send-money\/?$/.test(path)) return ["/guides/send-money/", "/guides/"];
  // Question pages, no longer built since 23 Dec 2026: the route, the house cost page or the guides.
  m = path.match(/^\/questions\/([a-z0-9-]+)\/?$/);
  if (m) {
    const q = (opts.questions || []).find((x) => x && x.slug === m[1]);
    const out = [];
    if (q && q.topic === "build" && q.country) out.push(`/cost-to-build/${q.country}/`, "/cost-to-build/");
    if (q && q.topic !== "build" && q.country && q.sender) out.push(`/send-money/${q.sender}-to-${q.country}/`);
    if (q && q.topic !== "build" && q.country) out.push(`/send-money-to/${q.country}/`);
    out.push("/guides/");
    return out;
  }
  if (/^\/questions\/?$/.test(path)) return ["/guides/"];
  m = path.match(/^\/fr\/rates\/([a-z]{3}-to-[a-z]{3})\/?$/);
  if (m) return [`/rates/${m[1]}/`, "/fr/"];
  // Old currency-pair pages (for example /rates/kwd-to-mad/ after a sending country was dropped).
  m = path.match(/^\/rates\/[a-z]{3}-to-[a-z]{3}\/?$/);
  if (m) return ["/rates/"];
  // Old country-to-country pages (/send-money/<sender>-to-<receiver>/).
  m = path.match(/^\/send-money\/[a-z]+-to-([a-z]+)\/?$/);
  if (m) return [`/send-money-to/${m[1]}/`, "/send-money-to/"];
  m = path.match(/^\/fr\/send-money\/[a-z]+-to-([a-z]+)\/?$/);
  if (m) return [`/fr/send-money-to/${m[1]}/`, "/fr/"];
  return null;
}
