// Where a missing old page should send visitors (see src/worker.js goneRedirect).
export function goneTarget(path) {
  let m = path.match(/^\/compare\/[^/]+\/([a-z]+)-to-([a-z]+)\/?$/);
  if (m) return [`/send-money/${m[1]}-to-${m[2]}/`, `/send-money-to/${m[2]}/`, "/send-money-to/"];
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
