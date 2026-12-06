// Rebuilds data/flight-places.json from Travelpayouts' public city and airport lists.
// Run by hand when the list should be refreshed: node scripts/build-flight-places.mjs
// The site build does not call this. It copies the file already in the repo, so a deploy
// never depends on Travelpayouts being reachable.
// Each row: [iata, name, country, airport count, preferred].
// Airport count is how many flightable airports sit in that city (0 for a single airport
// such as Heathrow). Preferred is 1 when the code is one of our quick-link cities, so a
// bare name like "Birmingham" means the city we already list when two cities share it.
import fs from "node:fs";

const out = new URL("../data/flight-places.json", import.meta.url);
const partners = JSON.parse(fs.readFileSync(new URL("../data/partners.json", import.meta.url), "utf8"));
const preferred = new Set();
for (const list of Object.values(partners.origins || {})) for (const row of list || []) preferred.add(row[0]);
for (const list of Object.values(partners.airports || {})) for (const row of list || []) preferred.add(row[0]);

const get = async (file) => {
  const res = await fetch(`https://api.travelpayouts.com/data/en/${file}`);
  if (!res.ok) throw new Error(`${file} ${res.status}`);
  return res.json();
};
const [cities, airports, countries] = await Promise.all([get("cities.json"), get("airports.json"), get("countries.json")]);
const countryName = new Map(countries.map((c) => [c.code, c.name]));
const airportCount = new Map();
for (const a of airports) {
  if (a.flightable && a.iata_type === "airport" && typeof a.city_code === "string") {
    airportCount.set(a.city_code, (airportCount.get(a.city_code) || 0) + 1);
  }
}
const codeOk = (c) => typeof c === "string" && /^[A-Z]{3}$/.test(c);
const places = [];
const seen = new Set();
for (const c of cities) {
  if (!c.has_flightable_airport || !codeOk(c.code) || seen.has(c.code)) continue;
  seen.add(c.code);
  places.push([c.code, c.name, countryName.get(c.country_code) || c.country_code, Math.max(airportCount.get(c.code) || 1, 1), preferred.has(c.code) ? 1 : 0]);
}
for (const a of airports) {
  if (!a.flightable || a.iata_type !== "airport" || !codeOk(a.code) || a.code === a.city_code || seen.has(a.code)) continue;
  seen.add(a.code);
  places.push([a.code, a.name, countryName.get(a.country_code) || a.country_code, 0, preferred.has(a.code) ? 1 : 0]);
}
places.sort((a, b) => a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]) || a[0].localeCompare(b[0]));
fs.writeFileSync(out, "[\n" + places.map((p) => JSON.stringify(p)).join(",\n") + "\n]\n");
console.log(`wrote ${places.length} places`);
