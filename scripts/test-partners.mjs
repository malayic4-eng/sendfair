// Checks the partner redirects (/go/flights, /go/esim, /go/<sponsor>) and the sponsor box on a build.
// Run after `node scripts/build.mjs`: node scripts/test-partners.mjs
import fs from "node:fs";
import path from "node:path";
import { onRequestGet } from "../functions/go/[provider].js";
import { sponsorsFor, sponsorLive, flightTarget, placeCode } from "../src/partner-links.mjs";

const DIST = path.resolve("dist");
const issues = [];
const check = (ok, msg) => { if (!ok) issues.push(msg); };

const partners = JSON.parse(fs.readFileSync("data/partners.json", "utf8"));
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const testPartners = {
  ...partners,
  sponsors: [
    { id: "live-builder", name: "Live Builders", category: "Builder", blurb: "x", url: "https://example.com/live", countries: ["kenya"], starts: day(-1), ends: day(30) },
    { id: "old-builder", name: "Old Builders", category: "Builder", blurb: "x", url: "https://example.com/old", countries: ["kenya"], starts: day(-60), ends: day(-1) }
  ]
};

// Fake Cloudflare context: assets served from dist/, with partners.json swapped for the test data.
function ctx(url) {
  const kv = new Map();
  return {
    request: new Request(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", referer: "https://sendfair.africa/flying-home/kenya/" } }),
    params: { provider: decodeURIComponent(new URL(url).pathname.split("/").pop()) },
    waitUntil: () => {},
    env: {
      SENDFAIR_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } },
      ASSETS: {
        fetch: async (u) => {
          const p = new URL(u).pathname;
          if (p === "/data/partners.json") return new Response(JSON.stringify(testPartners));
          const f = path.join(DIST, p);
          return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response("", { status: 404 });
        }
      }
    }
  };
}
const go = async (url) => (await onRequestGet(ctx(url))).headers.get("location");

const base = "https://sendfair.africa/go/";
// Travelpayouts tracked links (Aviasales program 100, Airalo program 541, marker 807652).
{
  // Dates relative to today so the check never goes stale.
  const iso = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10), dm = (s) => s.slice(8, 10) + s.slice(5, 7);
  const dep = iso(30), ret = iso(45);
  check(await go(base + `flights?o=LON&d=NBO&r=fly-kenya&dep=${dep}&ret=${ret}&pax=2`) === "https://tp.media/r?campaign_id=100&marker=807652&p=4114&trs=602820&u=" + encodeURIComponent(`https://www.aviasales.com/search/LON${dm(dep)}NBO${dm(ret)}2`), "flight link London to Nairobi with dates (tracked Aviasales)");
  check(/search%2FLON\d{4}NBO\d{4}1$/.test(await go(base + "flights?o=LON&d=NBO&r=fly-kenya")), "old links without dates still open a dated search");
}
{
  const away = await go(base + "flights?o=LON&d=LOS&r=fly-kenya");
  check(/\/search\/LON\d{4}LOS\d{4}1$/.test(decodeURIComponent(away || "")), "a flight can leave the country page for any city, such as Lagos");
  const anywhere = await go(base + "flights?o=" + encodeURIComponent("London") + "&d=" + encodeURIComponent("Dubai") + "&r=fly");
  check(/\/search\/LON\d{4}DXB\d{4}1$/.test(decodeURIComponent(anywhere || "")), "city names work, and the route does not have to be a country on the site");
  check(await go(base + "flights?o=not-a-city&d=NBO&r=fly") === "https://sendfair.africa/", "text that is not a city or an airport code is refused");
  check(await go(base + "flights?o=LON&d=LON&r=fly") === "https://sendfair.africa/", "the same place twice is refused");
}
check(await go(base + "esim?r=fly-kenya") === "https://tp.media/r?campaign_id=541&marker=807652&p=8310&trs=602820&u=" + encodeURIComponent("https://www.airalo.com/kenya-esim"), "esim link opens Airalo's Kenya page (tracked)");
check(/search%2F|kiwi\.com%2Fdeep%3Ffrom%3DLON%26to%3DNBO%26departure%3D\d{4}-\d{2}-\d{2}/.test(await go(base + "flights?o=LON&d=NBO&r=fly-kenya&via=kiwi")) && /kiwi\.com/.test(decodeURIComponent(await go(base + "flights?o=LON&d=NBO&r=fly-kenya&via=kiwi"))), "Kiwi.com dated search via=kiwi");
check(decodeURIComponent(await go(base + "kiwitaxi?r=fly-kenya")).includes("kiwitaxi.com/en/kenya"), "Kiwitaxi opens the Kenya page");
check(await go(base + "live-builder?r=build-kenya") === "https://example.com/live", "live sponsor forwards");
check(await go(base + "old-builder?r=build-kenya") === "https://sendfair.africa/cost-to-build/kenya/", "expired sponsor goes back to the calculator");
check(await go(base + "nobody?r=build-kenya") === "https://sendfair.africa/", "unknown id goes home");
check(/wise\.com/.test(await go(base + "wise?r=uk-kenya") || ""), "transfer providers still redirect");

// Wrapped (affiliate) links encode the destination into {url}.
const wrapped = flightTarget({ ...partners, travel: { ...partners.travel, flightsWrap: "https://tp.media/r?marker=1&u={url}" } }, { origin: "LON", dest: "NBO", receiver: "kenya", depart: "2026-12-18", ret: "2027-01-05", now: Date.parse("2026-11-21") });
check(wrapped === "https://tp.media/r?marker=1&u=" + encodeURIComponent("https://www.aviasales.com/search/LON1812NBO05011"), "flightsWrap encodes the destination");

check(sponsorsFor(testPartners, "kenya").map((s) => s.id).join() === "live-builder", "only live sponsors show");
check(!sponsorLive(testPartners.sponsors[1]), "expired sponsor is not live");

// Built pages
const read = (rel) => fs.readFileSync(path.join(DIST, rel), "utf8");
check(/sponsor-box/.test(read("cost-to-build/kenya/index.html")), "sponsor box on the Kenya calculator");
check(/sponsor-box/.test(read("cost-to-build/kenya/3-bedroom/index.html")), "sponsor box on a size page");
check(/flying-home\/kenya\//.test(read("send-money/uk-to-kenya/index.html")), "route page links to flying home");
check(/go\/flights\?o=LON&amp;d=NBO&amp;r=fly-kenya/.test(read("flying-home/kenya/index.html")), "flying-home page has flight links");
check(/Book a flight pages are affiliate links/.test(read("disclosure/index.html")), "disclosure says travel links are affiliate links");
check(/<h1>Book a flight<\/h1>/.test(read("flying-home/index.html")) && /class="fly-place"/.test(read("flying-home/index.html")) && !/name="d"[\s\S]{0,40}<select/.test(read("flying-home/index.html")), "book a flight page searches any city");
check(/Book a flight to Kenya/.test(read("flying-home/kenya/index.html")) && /Nairobi \(NBO\)/.test(read("flying-home/kenya/index.html")), "Kenya page is a book-a-flight page prefilled to Nairobi");
check(/Book a flight/.test(read("index.html")), "homepage calls the section Book a flight");
{
  const places = JSON.parse(fs.readFileSync("data/flight-places.json", "utf8"));
  check(placeCode("London", places) === "LON", "London means the city with the most airports");
  check(placeCode("Birmingham", places) === "BHX", "a shared name uses the city we already list");
  check(placeCode("Barcelona", places) === null, "a shared name with no preferred city is not guessed");
  check(placeCode("DXB", places) === "DXB" && placeCode("London Heathrow Airport", places) === "LHR", "an airport code or airport name is accepted");
  check(placeCode("https://evil.example", places) === null, "a web address is not a place");
}
check(/\/search\/LON\d{4}NBO\d{4}1$/.test(decodeURIComponent(flightTarget(partners, { origin: "LON", dest: "NBO", receiver: "kenya" }) || "")), "flight links carry travel dates (Aviasales can't search without them)");
check(/\/search\/LON1812NBO05012$/.test(decodeURIComponent(flightTarget(partners, { origin: "LON", dest: "NBO", receiver: "kenya", depart: "2026-12-18", ret: "2027-01-05", adults: "2", now: Date.parse("2026-11-21") }) || "")), "chosen dates and travellers are used");
check(/class="fly-form"[\s\S]*name="dep"[\s\S]*name="ret"/.test(read("flying-home/kenya/index.html")), "flying-home page has a date search form");
check(/go\/kiwitaxi\?r=fly-kenya/.test(read("flying-home/kenya/index.html")), "flying-home page has airport pickup links");
check(!/go\/klook\?r=fly-ghana/.test(read("flying-home/ghana/index.html")) && /go\/klook\?r=fly-kenya/.test(read("flying-home/kenya/index.html")), "activities only where listed");
check(/advertise\//.test(read("sitemap.xml")) && /flying-home\/kenya\//.test(read("sitemap.xml")), "new pages in the sitemap");

if (issues.length) { console.error("partner test failed:\n  " + issues.join("\n  ")); process.exit(1); }
console.log("partner test: all checks passed");
