# SendFair – project handbook for Claude

Read this first. It records how SendFair works, what has been decided, and what is still open, so any Claude session (from any account) can pick up the work.

## Owner and how to work with him

- Owner: Dr. Caleb Simiyu Malayi ("Wagwan"), Nairobi (EAT, UTC+3). Legal entity: Continental Flow Ltd. Contact on site: hello@sendfair.africa.
- He is not technical. Explain in plain words, give numbered click-by-click steps, and say which browser tab or page.
- Never ask him to paste passwords, API keys, tokens or client secrets into chat. He types those into the page himself.
- He accepts terms of service, consent screens and security settings (Cloudflare Access, Google Cloud ToS) himself. Claude does not.
- Work on a branch, open a PR via the REST API (`gh api repos/malayic4-eng/sendfair/pulls ...`; GraphQL `gh pr create` is blocked), and merge when he has asked for the change.

## What SendFair is

https://sendfair.africa. Two halves:
1. **Send money home**: compares money transfer providers (total cost incl. FX margin) from the UK, US, Canada etc. to African countries. Priority routes in `config.json` → `priorityRoutes`.
2. **Build a house back home**: `/cost-to-build/` calculator, `/material-prices/`, `/same-house/`, guides such as `/when-a-quote-looks-wrong/`, and **Quote Check** (paid quote analysis, NOT open yet).

Also: `/send-money-to/`, country pages, `/follow/` (one link to all socials, with QR).

**Website photos (22 Nov 2026):** high-resolution Unsplash photos (all ≥3,900 px, from `data/social/photos.json`) listed in `data/site-photos.json`: a banner on each `/send-money-to/<country>/` (`hub`) and `/cost-to-build/<country>/` (`build`) page, photo cards for six countries in the homepage "Where are you sending?" block (`home`), and a photo on the three homepage build cards. The Worker serves them from our own address, `/img/<id>-<wide|card>-<width>.webp` (`src/site-photos.mjs`, widths 480–2560, WebP q82, cached a year), so visitors never connect to Unsplash; only listed photos and widths are served. Owner's rules: real photos only (no AI images of houses), very high quality, no photos on comparison tables or calculators. Mali has no landscape photo yet, so its pages show none.

Brand images: `brand/` (HD logo PNG/SVG, YouTube profile, banner, watermark), rendered by `node scripts/brand-assets.mjs`.

## Tech

- Static build: `npm run build` → `scripts/build.mjs` writes `dist/`. Tests: `npm test`.
- Cloudflare Worker: `src/worker.js` + `functions/`. Config `wrangler.jsonc`. Bindings: `SENDFAIR_KV`, `AI`, `QUOTE_CHECK_FILES` (R2).
- Deploys: Cloudflare Workers Builds from GitHub. Production `npx wrangler deploy`; previews `npx wrangler preview`. Build command for both is `npm run build` (previews failed before this was set).
- Public R2 media: `config.socialMediaBase`; daily reel at `social/<date>/reel.mp4` + `manifest.json`.
- Rates data: Wise Comparison API feed (`scripts/fetch-wise-feed.mjs`, `apply-wise-feed.mjs`), hourly via `.github/workflows/update-midmarket.yml`. The feed doesn't say how money is paid out, so `data/payout-methods.json` (learned by `learnPayoutMethods` from hand checks, per provider and receiving country, only grows) fills feed quotes' payout; this is what unlocks wallet pages. The daily rate check (21 Nov prompt) also reads Remitly/Sendwave/Wise for Tanzania, Rwanda, Senegal, Côte d'Ivoire, Cameroon, Ethiopia (UK and US) and records delivery times.
- Admin: `/admin` (Rate Desk) behind Cloudflare Access app "SendFair Rate Desk" plus an admin cookie. `/admin/social` (TikTok/YouTube connect), `/admin/comments` (comment reply drafts), `/admin/quote-checks/`.
- GitHub secrets cannot be set from Claude sessions (API blocked through the proxy), so platform tokens live in KV via the admin pages.

## Social automation

- Workflows: `social-reels.yml` (07:45 UTC daily, posts about 11:00 Nairobi), `social-carousel.yml`, `social-weekly.yml` (Mondays: performance + `data/social/weights.json`), `social-comments.yml` (05:00 UTC drafts), `social-token-check.yml`.
- Content: `scripts/social-content.mjs`. Templates in `data/social/schedule.json`: route, house, best-vs-average, material, tip, rate-move, wallet, school-fees, quote-check. The template comes from the weekly calendar (`schedule.week`, see below); weekly weights only reorder a day's options. `pickTemplate` (weights with a ~25% building floor) is used only if `schedule.week` is set to `false`.
- **Social log saving (22 Nov 2026):** every workflow that writes `data/social/log.json` saves it with `scripts/save-social-log.sh`, which merges this run's entries into the log on GitHub (`scripts/merge-social-log.mjs`) and retries, instead of `git pull --rebase` (a rebase conflict on 21 Nov dropped a run's log, which risks double posts). The legacy `social-posts.yml` and `post-facebook.yml` workflows are disabled in GitHub (22 Nov). Instagram trial Reels are off (`schedule.igTrialReels: false`; Instagram refused them with error 2207081).
- **Decision:** do NOT build content only around money transfers. House building and other services get strong engagement. Keep a mix.
- **Country rotation (owner's rule): no country repeats until all 17 have had a Reel.** `scripts/social-content.mjs` reads the posted Reels in `data/social/log.json` and picks the first country in `REEL_ORDER` not yet used this cycle (Kenya, Nigeria, Ghana lead each cycle). Material reels (four countries) don't use a turn. A country without enough data for the day's template is skipped and stays due. (An audience-weighted rotation added 19 Nov repeated Nigeria; replaced 20 Nov.)
- **Owner's rules (21 Nov 2026): a Reel every day on every platform** (`schedule.carouselDays` is `[]`; no carousel days), and **photo backgrounds on every frame**: the hook and CTA show the country photo, number cards and end card sit on the same photo under a country-colour wash (`background(..., "dim")` in `scripts/reel-design.mjs`). Don't go back to plain coloured backgrounds.
- **Weekly mix (owner's plan, 21 Nov 2026), so every service is posted, not just rates.** Reel at about 11:00 Nairobi daily (owner's choice 22 Nov 2026; was 20:30), service by weekday (`schedule.week`, `dayOptions` in `social-content.mjs`; weights reorder options within a day): **Building-heavy from 23 Nov 2026 (owner's choice: house Reels far outperform rate Reels, best 8.4K views vs tens):** Mon rate of the day · Tue house cost · Wed house cost · Thu material prices · Fri house cost or school fees (`school-fees`, Kenya/Nigeria/Ghana/Uganda) · Sat rate alert, best vs average or mobile money (`wallet`) · Sun "Is your quote fair?" (`quote-check`, listed city prices, leads to Quote Check). **Every Reel follows the country rotation (22 Nov 2026):** school-fees and quote-check only use a country still due and use its turn (route `<cid>-country-<template>`); if no due country has the data the day falls back to its next option. Carousels use the day's Reel country (land: that country if it has a guide, else Kenya/Nigeria/Ghana in turn) and use no turn. **Service carousels** at about 11:00 Nairobi Tue/Thu/Sat (run right after the Reel; same concurrency group) on Instagram (carousel) and Facebook (multi-photo post): `scripts/social-carousel.mjs` + `.github/workflows/social-carousel.yml`, slides in R2 `social/<date>/carousel/`. Topics (`schedule.carouselWeek`): Tue buying land (Kenya/Nigeria/Ghana in turn, from `data/land-guides.json`) · Thu flying home (1–24 Dec alternates with Christmas) · Sat stage payments (`data/build-stages.json`), alternating with the free checklist (`data/checklist.json`). Monthly Cost Index carousel: add once the first issue exists (1 Dec). **Campaigns (22 Nov 2026):** a seasonal strip under the header on English pages (`seasonStrip` in build.mjs): 1–24 Dec Christmas sending, 26 Dec–20 Jan January school fees; 1–20 Jan the Saturday carousel is school fees. Email drafts in `docs/emails/` (checklist welcome automation, Christmas on 1 Dec, school fees on 29 Dec). **Build cost survey:** `/cost-to-build/survey/` posts to `/api/build-survey` (KV `bsurv:`), answers at `/admin/build-survey` (CSV download); only totals/averages are ever published.
- Every post/reel ends with "Follow us everywhere: sendfair.africa/follow".
- **Video quality (21 Nov 2026):** Meta's Reel insights marked "Content quality" down (captions and 9:16 were fine; Facebook captions upload works). Reels were ~0.4 Mbps with no motion. Now encoded at CRF 17 (~1.2 Mbps for flat graphics) with a slow 3% zoom over the whole clip; the CTA card says "Share with someone who sends money home" (building: "…building back home") and the end card "Follow for a daily rate and build-cost check".
- **Music:** every platform gets `reel-music.mp4` (the video plus a royalty-free bed from `data/social/music.json`, downloaded into `assets/music` by the workflow); `reel.mp4` (silent track) is the fallback. **Owner's rule: the music matches the Reel's country** (Kenya Gengetone/Benga, Nigeria Afrobeats, Ghana Highlife, South Africa Amapiano, etc.; plan in `music.json` → `styles`). `pickTrack` in `scripts/social-reel.mjs` uses a track whose `countries` include the Reel's country, else the `default` track (Afrobeats). Tracks are original, made with vidIQ (25 credits each; plan 150 credits/month, renews ~22nd), never real artists' songs. Tracks so far (23 Nov 2026): Afrobeats (Nigeria, default), Gengetone/Benga (Kenya), Highlife (Ghana), Bongo Flava (Tanzania, Uganda, Rwanda), Coupé-décalé (Côte d'Ivoire, Senegal, Mali), Rumba/Soukous (DRC, Cameroon). Amapiano (South Africa, Zimbabwe, Zambia) was refused by vidIQ's content filter (credits refunded); retry with a reworded prompt. Ethiopia, Morocco, Egypt on the default. Instagram's API accepted a library-song name but didn't attach music, so `schedule.igMusic` is `false`.
- Facebook: Reel daily. The site link goes in the caption (`schedule.fbLinkInComment: false`) because first comments fail: the Meta app lacks pages_manage_engagement / pages_read_user_content (and instagram_manage_comments on Instagram). Set it to `true` once Meta approves those permissions. Instagram: "link in bio" plus a question as first comment. Best single result so far: a Facebook Reel with ~8.2k views.
- **YouTube Shorts:** connected (Nov 2026) on channel "SendFair" @sendfair via Google Cloud project `sendfair`, OAuth client "SendFair Worker". Shorts are public (checked 23 Nov 2026). The Worker cron (`*/20 17-19 * * *` UTC = 20:00–22:59 Nairobi, UK evening; moved 23 Nov 2026) posts the daily reel once. **Engagement pack (23 Nov 2026):** search-first titles (`ytTitle` in social-content.mjs: "Send money from the UK to Uganda: who gives the most today? 🇺🇬 #Shorts", "Cost to build a 3-bedroom house in Senegal"), three focused hashtags, tags, language, a subscribe line; after upload the Worker adds English captions (`captions.en_US.srt`, uploaded to R2 by the workflow), adds the Short to its series and country playlists (created once, ids in KV `social:yt:playlists`) and posts a question comment (owner pins it in the app). These extras need the `youtube.force-ssl` scope: the owner reconnected YouTube with it on 23 Nov 2026 (if extras show "skipped: Reconnect", a scope box was left unticked: reconnect again). Failed extras are retried by the next cron run. **Weekly long video:** `scripts/weekly-video.mjs` + `.github/workflows/weekly-video.yml` (Sundays 09:10 UTC) render "Best rates to send money to Africa this week" (1920x1080, ~3 min, a chapter per country with ≥2 ranked services, summary, subscribe card, landscape photos via `fetch-reel-photos.mjs --wide`, music bed) to R2 `social/weekly/<date>/`; the Worker (`postYouTubeWeekly`) posts it that evening with chapters, captions, custom thumbnail (needs a phone-verified channel), the "Weekly rate check" playlist and a question comment. Check the "Last 7 days" table on `/admin/social`.
- **TikTok:** developer app "SendFair" (Individual, app id 7710187020707039240) created 20 Nov 2026. URL prefix https://sendfair.africa/ verified with `src/icons/tiktok*.txt` (keep that file). Sandbox "SendFair test" is configured: icon `brand/app-icon-1024.png`, category Finance, Login Kit with redirect `https://sendfair.africa/admin/social/callback/tiktok`, Content Posting API with Direct Post on, scopes user.info.basic, video.upload, video.publish. Our poster uses FILE_UPLOAD, so no media-domain verification is needed. Production draft is NOT saved: TikTok refuses to save it without a demo video, which must show the flow working in the sandbox (owner connects @sendfair as a sandbox target user, saves the sandbox keys on `/admin/social`, connects, posts today's Reel, and screen-records it). Then fill Production the same way (the review explanation text is in `docs/tiktok-review.md`) and submit. Until approved, posts are private: `config.tiktokAudited` is `false`, so the poster sends `SELF_ONLY` (TikTok refuses public posts from unaudited apps with `unaudited_client_can_only_post_to_private_accounts`). Set it to `true` once TikTok approves the app. Keep TikTok auto-post OFF until then unless @sendfair is private.
- Weekly trends: a scheduled task "SendFair weekly social trends" (Mondays) writes `data/social/trends.json` via vidIQ (building ≥3 items, transfers 2, other 1).
- **Profiles audit (23 Nov 2026):** Facebook Page username is now **facebook.com/sendfairafrica** (`sendfair` was taken); action button "Sign up" → `sendfair.africa/?ref=fb#alerts` (rate alerts); five services listed (comparison, house calculator, rate alerts, material prices, flights home); best Reel (DR Congo house cost, 8.4K views) pinned. The featured welcome post still says rates refresh "every 30 minutes" (they refresh hourly): owner to edit. YouTube: new keyword-rich description (≤1,000 chars), 7 links (first: Compare today's rates), extra channel keywords, Home tab switched on; custom thumbnails need phone verification (Settings → Channel → Feature eligibility → Intermediate). TikTok (@sendfair): 25 followers vs 241 following, no pinned videos, no website link (app only), 6 videos; the browser pane is signed out of TikTok.
- **French (23 Nov 2026):** for Senegal, Côte d'Ivoire, Cameroon, Mali, DR Congo, Morocco and Rwanda, `frenchFor()` in social-content.mjs puts a French version (French labels, same figures, link to the `/fr/` page where one exists) before the English in Instagram, Facebook and TikTok captions, and YouTube gets a French title/description as `localizations.fr` (Worker sends `part=...,localizations`). The video frames stay English.
- **Pinterest (23 Nov 2026):** `scripts/social-pinterest.mjs`, a step in social-reels.yml after the publish, pins the day's `image.png` (4:5 figures card) to "Building a house in Africa: real costs" (building templates) or "Sending money to Africa" (boards created on first use), linking with `?ref=pin`. Does nothing until the owner sets GitHub secrets PINTEREST_APP_ID, PINTEREST_APP_SECRET, PINTEREST_REFRESH_TOKEN (Pinterest business account + developer app; refresh token lasts a year). Visibility pack doc (press release, pitch + media list, directory listings, widget outreach), 23 Nov 2026: https://claude.ai/artifact/TU1wPBfqAeANvSGFx8WpTU
- Possible missing Meta permissions for comments/insights: pages_manage_engagement, instagram_manage_comments, read_insights, instagram_manage_insights.

## Build cost data: rules and known problems

Data: `data/build-costs.json` (17 countries; Kenya = Nairobi). Logic: `src/build-cost.js`. Master research register (owner's spreadsheet, Nov 2026): 327 items in 20 categories, ~116 with a captured price (mainly Integrum 2026 Nairobi/Central handbook, FixIt, Fatali, Muhindi, NCA fee schedule).

Rules:
- Never put an all-in work rate (materials + labour + plant + overhead, e.g. Integrum) and a retail material price in the same total without saying so. Don't compare them.
- Every price needs a source, URL, unit, location and date. Show ranges, and label each line verified / guide / estimate.
- Don't publish generic structural (foundation/steel/concrete) quantities as advice. Point to drawings and an engineer, and a soil test first.

Known problems found Nov 2026, fixed 20 Nov 2026 (PR "Build cost accuracy"):
1. Kenya `wc`, `tank`, `carpenter` now have Kenyan sources (Shabbiri Hardware, CTM, KeNHA Price Reference Guide May 2026). `plumber`, `spark`, `painter` use KeNHA's Nairobi artisan day rates and are marked `guide: true` because KeNHA publishes no trade-specific rate. No Kenya line borrows from Ghana any more.
2. `gutter` and `formwork` carry `"allIn": true`; the receipt shows an "All-in rate" tag and the source says no separate labour is added.
3. Countries can set `pricesDated` (Kenya: "August to November 2026"); the sources panel shows it before the list review date.
4. Sand and ballast have low/typical/high options and state the assumed lorry volume.
5. Shower and sink have a second retailer's options. Basin still comes from one list.
Quote Check fixture for Kenya now matches 17 lines (the water tank has a Kenyan price).

Not priced at all yet: land/legal, site studies, professional fees, most of excavation/foundations as activities, waterproofing, drainage beyond the septic tank, most external works, appliances/solar/security, testing and handover.

## Everything that runs on a schedule

Times are UTC unless marked Nairobi (Nairobi = UTC+3).

**Claude scheduled tasks** (tied to the Claude account that created them; they do NOT move with the repo). The full prompts are in `docs/scheduled-tasks/` so they can be recreated word for word on another account:
| Task | When | What | Prompt |
|---|---|---|---|
| SendFair daily rate check (**paused 21 Nov 2026: "device_absent", needs the owner's computer + Claude desktop app online**) | 09:37 and 19:37 Nairobi daily (evening = backup) | Reads provider rates in the owner's built-in browser, updates `data/quotes.json`, `mid-overrides.json`, Monday Trustpilot ratings, history; pushes; sends a WhatsApp-ready summary. Needs the owner's computer + Claude desktop app on. | `docs/scheduled-tasks/daily-rate-check.md` |
| SendFair weekly social trends | Mondays 09:13 Nairobi | vidIQ scan of trending Shorts/Reels/TikToks (≥3 building, 2 transfers, 1 other), writes `data/social/trends.json`. | `docs/scheduled-tasks/weekly-social-trends.md` |

**GitHub Actions** (in `.github/workflows/`, move with the repo):
| Workflow | When | 
|---|---|
| update-midmarket.yml | hourly at :17 (Wise feed / mid rates) |
| extra-providers.yml | paused (schedule commented out: TransferGo/Paysend rates couldn't be verified as real customer rates); manual only |
| seo-audit.yml | daily 03:15 |
| price-review.yml | daily 04:30 |
| social-comments.yml | daily 05:00 (comment reply drafts) |
| indexnow.yml | daily 05:41 |
| social-reels.yml | daily 07:45 (makes and posts the daily Reel, about 11:00 Nairobi) |
| social-carousel.yml | Tue/Thu/Sat 07:45 (service carousel to Instagram and Facebook, after the Reel) |
| social-weekly.yml | Mondays 07:00 (performance report + weights) |
| weekly-video.yml | Sundays 09:10 (weekly long YouTube video to R2; the Worker posts it that evening) |
| fares.yml | Tuesdays 06:23 (monthly flight prices via Travelpayouts Data API; needs secret TRAVELPAYOUTS_TOKEN, does nothing without it) |
| monthly-report.yml | 1st of month 06:00 |
| freshness.yml | 1st of month 09:00 |
| post-launch, social-token-check, partner-feeds | manual only (Run workflow button) |
| social-posts, post-facebook | disabled in GitHub (legacy, 22 Nov 2026) |
| pr-check.yml | on every pull request |

**Cloudflare Worker crons** (`wrangler.jsonc`, handled in `src/worker.js` `scheduled`):
| Cron | What |
|---|---|
| 08:30 and 18:30 daily | rate alerts and confirmation emails |
| 03:00 daily | Quote Check purge of old uploads and reports |
| every 20 min 17:00–19:59 (20:00–22:59 Nairobi) | post today's Reel to YouTube Shorts / TikTok once, and on Sundays the weekly long video (`functions/social/post.js`) |

If you add, change or delete any of these, update this section and the matching file in `docs/scheduled-tasks/`.

## Open to-do list (as of 20 Nov 2026)

- Build data: next, verify the top 40–50 Nairobi items with dated quotes; add a second basin source.
- Search Console (checked 20 Nov 2026): all 8 main pages are indexed. The ~245 "Crawled – currently not indexed" are long-tail amount pages (/send-money/<route>/<amount>/) and minor-route compare pages; leave them unless they start getting impressions.
- Owner's own steps: Instagram bio link, TikTok website link (app), WhatsApp Channel description, all set to `sendfair.africa/follow`. Claude can't do these: Instagram is signed out in the browser pane and the other two are phone-app only. Note: the Facebook login in the browser pane opens Meta Business Suite for an unrelated page "Onlineshop.com"; don't edit it.
- Check the first YouTube Short and, if private, guide him through the YouTube API audit. Channel set up 20 Nov 2026: description, link to /follow, profile picture, banner, watermark, contact email hello@sendfair.africa. Owner set country of residence and keywords himself.
- TikTok: owner adds @sendfair as sandbox target user, saves sandbox keys on /admin/social, connects, posts a test, records a demo video; then Claude fills Production and the owner submits for review.
- Affiliate programmes with transfer providers (0 of 26 have `affiliateUrl`); AdSense slots are empty. Website audit (20 Nov 2026) is a Claude doc: https://claude.ai/artifact/GtttXHxF8EmB4pME2Z5eXE
- Travelpayouts: joined 25 programs (account ID 807652, source 602820). Not yet joined (owner must accept terms): Booking.com, Trip.com, Agoda, DiscoverCars, VisitorsCoverage, GetYourGuide, Viator. Payout method not set yet (owner). Travel pack (21 Nov 2026): eSIM links open Airalo's country page (`travel.esimCountryUrls`), Kiwitaxi opens kiwitaxi.com/en/kenya for Kenya (`extras[].countryUrls`), flight form has "Also try Kiwi.com" (`/go/flights?via=kiwi`, `travel.kiwiUrl` dated deep link), intui.travel and Compensair added, travel block on the Christmas page and WhatsApp summary, and "<city> to <city> flight prices by month" pages (`writeFarePages`, from `data/fares.json`, built only when the owner saves TRAVELPAYOUTS_TOKEN as a GitHub secret). Unused joined programs judged not useful for Africa routes: Welcome Pickups, GetRentacar, Localrent, AutoEurope, BikesBooking, Go City, Radical Storage, Tiqets, WeGoTrip, KKday, GigSky, Drimsim.
- Flights (21 Nov 2026): Aviasales links had no dates (`?params=LONNBO1`), so visitors landed on an empty search and couldn't book. Now `travel.flightsUrl` is `/search/{from}{dep}{to}{ret}{adults}` (DDMM), `tripDates()` in `src/partner-links.mjs` fills defaults (in 3 weeks, back 2 weeks later), and each flying-home page has a search form (from, to, dates, adults) posting to `/go/flights?o&d&dep&ret&pax&r`.
- Build price verification list: `docs/build-price-verification.md` (top 15 lines = 86% of the Kenya estimate). 21 Nov 2026: steel updated (KES 1,200 per Y12 bar), cement brand options added, boundary/septic/kitchen/wardrobe tagged all-in, roof timber marked guide and under review (likely 2–3× too high vs a KES 280k–420k whole-roof guide). Quote Check pilot plan: `docs/quote-check-pilot.md` (free, by hand, 10–20 quotes, success criteria before opening paid).
- Verify the top 40–50 Nairobi build items with dated quotes, then pilot Quote Check with a small group. Quote Check must only judge lines with a like-for-like benchmark; otherwise say "no benchmark".
- Later: cost-by-house-size pages per country, real-build cost survey, decide depth for non-priority countries.

## History (merged PRs)

#11 audit fixes (data accuracy, slimmer homepage, `/send-money-to/`, noindex near-duplicates, hourly data job, PR checks) · #12 `/follow` page · #13 follow line in posts/reels · #14 daily Facebook reel · #15 engagement automation (posting time, first comments, series, weekly weights, comment drafts, TikTok/YouTube posting) · #16 fix "Forbidden (bad origin)" on `/admin/social` (Referrer-Policy same-origin) · #17 this handbook · #18 schedule list and scheduled-task prompts · #19 YouTube (@sendfair) added to footer, /follow page and site structured data (`config.youtubeUrl`) · #20 /follow title · #21 brand assets · #25 build cost accuracy (Kenyan sources, all-in tags, price dates, ranges) · #35 Reel music by country · #36 Travelpayouts trip extras on flying-home pages (Kiwitaxi, GetTransfer, Economybookings, QEEQ, Yesim, Saily, Kiwi.com, AirHelp, Klook; `partners.json` → `travel.extras`, redirect `/go/<id>?r=fly-<country>`) · #37 homepage shows all four services (send, build, check a quote, fly home), titles with the year, cross-links on route pages, services OfferCatalog JSON-LD · #38 audit fixes (accessibility 100, fonts.css inlined, shorter consent banner, clear route counts, Quote Check waiting list tagged `quote-check` in Buttondown).

· #43 growth pack (21 Nov 2026): GA4 `partner_click` event on every /go/ click and flight-form search (params partner, partner_kind, route, page_type; owner marks it a key event in GA4); material price pages `cost-to-build/<kenya|nigeria|ghana>/price-of-<cement|steel-bars|blocks|sand|ballast|roofing-sheets|tiles>/` and `mason-day-rate/` (`MATERIAL_PAGES`, no structural quantities); monthly guides `guides/best-way-to-send-money/<s>-to-<r>/` for priority routes (month in title, this month's winners from `history.json`); builder stage-payment planner `cost-to-build/stage-payments/` (split 15/25/15/30/15, editable, saved in localStorage, Compare links with ?amount=); question pages with no data are no longer linked.

· #44 content pack 2 (21 Nov 2026): wallet pages `send-money-to/<country>/<wallet>/` (mobile-money ranking per sender; only the first-listed wallet per country is indexed because the ranking is per country, not per wallet); land guides `guides/buying-land/<kenya|nigeria|ghana>/` (`LAND_GUIDES`, sources cited, "not legal advice"); `send-money-home-for-christmas/`; `school-fees/<kenya|nigeria|ghana|uganda>/` (what to send to cover a fee with today's best service); `for-communities/` outreach page; WhatsApp channel strip + "Share on WhatsApp" on new pages; `admin/whatsapp/` ready-to-paste weekly summary. The monthly Remittance Cost Index (`reports/`, monthly-report.yml) publishes its first issue on 1 Dec.

· #47 visibility (21 Nov 2026): `llms.txt` (summary for AI assistants with today's best services and key pages, rebuilt each build); free lead magnet `downloads/building-from-abroad-checklist/` (Buttondown tag `checklist`, reveals printable `.../print/`), linked from country calculators, stage planner and land guides. Visibility kit (press release, media list, forum answers, creators, Metricool, search steps) is a Claude doc: https://claude.ai/artifact/YFifZwW8kELQHXJELdoUiu. Metricool has no networks connected yet.

Keep this file up to date when something important changes.
