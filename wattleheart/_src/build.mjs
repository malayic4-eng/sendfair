import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const dogs = [
  {
    slug: "maple",
    name: "Maple",
    sex: "female",
    status: "available",
    fee: 648,
    age: "14 months",
    coat: "Apricot",
    state: "NSW",
    size: "Toy",
    photo: "maple.jpg",
    gallery: ["maple.jpg", "maple-2.jpg"],
    with: "Calm with older children",
    blurb: "A soft apricot girl who leans in for a cuddle and settles once the house is quiet.",
    story: "Maple came into care when her family moved overseas and could not take her. In foster care she learned that sofas are for sleeping and doorways are for greeting people, not guarding them. She walks nicely on a lead, sleeps through the night, and likes one person in the room while she chews a toy.",
    needs: "A home that can brush her three times a week and keep her company through the day. She can be alone for about four hours once she knows the routine."
  },
  {
    slug: "banjo",
    name: "Banjo",
    sex: "male",
    status: "available",
    fee: 710,
    age: "3 years",
    coat: "Apricot",
    state: "VIC",
    size: "Toy",
    photo: "banjo.jpg",
    gallery: ["banjo.jpg"],
    with: "Good with dogs he knows",
    blurb: "A cheerful boy with a curly coat and a habit of carrying his lead to the door.",
    story: "Banjo was surrendered when his owner’s work hours changed and he was left alone too long. He is bright, affectionate, and already toilet trained. He knows sit, wait, and his own name. New dogs need a slow introduction; people are his favourite thing.",
    needs: "A family who will keep up short training games. He does best with a walk morning and evening and a puzzle toy when someone is out."
  },
  {
    slug: "pippa",
    name: "Pippa",
    sex: "female",
    status: "available",
    fee: 665,
    age: "5 years",
    coat: "Cream",
    state: "QLD",
    size: "Small",
    photo: "pippa.jpg",
    gallery: ["pippa.jpg"],
    with: "Prefers a quieter house",
    blurb: "A cream girl with a thoughtful face, happiest on a lap or in a patch of sun.",
    story: "Pippa lived with one person for most of her life. When that home could no longer care for her, she arrived wary and left the foster gate only after a week of treats. She is now relaxed with her carer, polite with visitors, and uninterested in rough play.",
    needs: "An adult household, or older children who sit down to pat her. She is not a park dog who wants to wrestle. A shaded yard in Queensland heat matters."
  },
  {
    slug: "winnie",
    name: "Winnie",
    sex: "female",
    status: "available",
    fee: 690,
    age: "18 months",
    coat: "White and apricot",
    state: "WA",
    size: "Toy",
    photo: "winnie.jpg",
    gallery: ["winnie.jpg"],
    with: "Learning cat manners",
    blurb: "A fluffy white-and-apricot girl who still has a puppy bounce and a very waggy tail.",
    story: "Winnie was found tied outside a regional pound with no ID. She is healthy, curious, and fond of grass, laps, and anything that squeaks. Her foster home has a patient cat. Winnie watches the cat now instead of chasing, which is progress.",
    needs: "A home with time for a young dog. Two walks a day, a brush, and someone who will keep training kind and short."
  },
  {
    slug: "hugo",
    name: "Hugo",
    sex: "male",
    status: "available",
    fee: 705,
    age: "2 years",
    coat: "Cream",
    state: "SA",
    size: "Small",
    photo: "hugo.jpg",
    gallery: ["hugo.jpg"],
    with: "Loves people and parks",
    blurb: "A grinning cream boy who thinks every visitor has come especially for him.",
    story: "Hugo’s first family loved him and ran out of time. He is social, sturdy for a small cavoodle, and already good in the car. He greets with his whole body and settles once the hello is done. He has lived with another small dog and copied their calm.",
    needs: "Daily exercise and a family who enjoys having a dog in the conversation. He will be sad if he is shut away from people."
  },
  {
    slug: "lulu",
    name: "Lulu",
    sex: "female",
    status: "available",
    fee: 630,
    age: "11 months",
    coat: "Red",
    state: "ACT",
    size: "Toy",
    photo: "lulu.jpg",
    gallery: ["lulu.jpg"],
    with: "Puppy energy, gentle mouth",
    blurb: "A red puppy with a white chest, still growing into her ears and her manners.",
    story: "Lulu was the last of a litter that a family could not place. She is vaccinated, microchipped, and booked for desexing as soon as her vet gives the date. She follows her foster carer from room to room and is learning that hands are for pats, not chewing.",
    needs: "A home ready for a puppy: toilet trips, short training, and no long days alone. The adoption contribution is lower because desexing is still ahead, and we keep that appointment."
  },
  {
    slug: "scout",
    name: "Scout",
    sex: "male",
    status: "available",
    fee: 698,
    age: "1 year",
    coat: "Apricot",
    state: "NT",
    size: "Small",
    photo: "scout.jpg",
    gallery: ["scout.jpg"],
    with: "Needs a real walk",
    blurb: "An apricot boy who runs like the lawn is a racetrack and then flops in the shade.",
    story: "Scout was signed over by a Darwin household that wanted a cuddly dog and got an athlete. He is affectionate and bright. He pulls when excited and walks politely after the first ten minutes. Heat bothers him, so walks are early.",
    needs: "Someone who will exercise him before the day gets hot, and a cool place to sleep. An apartment is fine if the walks are real."
  },
  {
    slug: "nori",
    name: "Nori",
    sex: "male",
    status: "reserved",
    fee: 680,
    age: "4 years",
    coat: "Black and white",
    state: "TAS",
    size: "Toy",
    photo: "nori.jpg",
    gallery: ["nori.jpg"],
    with: "Reserved for a Hobart family",
    blurb: "A black-and-white boy with a serious face and a very soft spot for his foster dad.",
    story: "Nori arrived thin and unsure. Months of regular meals, a quiet garden, and one steady person changed him. A Hobart family has been matched and is in the home visit stage. If that match does not go ahead, he will come back to the available list.",
    needs: "Until the match is confirmed, please do not apply for Nori. You can ask to be the next call if the reservation falls through."
  }
];

const credits = [
  ["maple.jpg and maple-2.jpg", "Aivi1987", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:F1_Red_Toy_Cavoodle_Puppy.jpg"],
  ["banjo.jpg", "Minisini", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Cavoodle_Dog.jpg"],
  ["pippa.jpg", "Stella & Seth", "Public domain", "https://commons.wikimedia.org/wiki/File:Cavapoo_(Female).jpg"],
  ["winnie.jpg", "Rymcc4", "Public domain", "https://commons.wikimedia.org/wiki/File:Image-Cavapoo_puppy.JPG"],
  ["hugo.jpg", "Ellisn95", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:A_cockapoo.jpg"],
  ["lulu.jpg", "Elliskimoo", "CC0", "https://commons.wikimedia.org/wiki/File:Ella_the_Cavapoo_puppy.jpeg"],
  ["scout.jpg", "Rhododendrites", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Cavapoo_(12015).jpg"],
  ["nori.jpg", "Blambert1", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Cavoodle_Buffy.jpg"],
  ["hero.jpg", "Ellisn95", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Bonnie_good_girl.jpg"],
  ["play.jpg", "Rhododendrites", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Cavapoo_and_maltipoo_playing_(11854).jpg"],
  ["couch.jpg", "HRSmith1", "CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Dog_Cockapoo.jpg"]
];

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const nav = (active) => {
  const item = (href, key, label) => `<a href="${href}"${active === key ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<header class="site-header">
    <div class="announce">Adoption contributions cover vet care. Every cavoodle is microchipped and vaccinated before they go home.</div>
    <div class="bar">
      <a class="logo" href="/">
        <span class="logo-mark" aria-hidden="true">♡</span>
        <span><strong>Wattleheart</strong><small>Cavoodle rescue</small></span>
      </a>
      <nav class="nav" id="site-nav" aria-label="Main">
        ${item("/", "home", "Home")}
        <div class="drop">
          <button class="nav-link" aria-expanded="false">About us <span class="caret">▾</span></button>
          <div class="drop-panel">
            <a href="/about/">Our story</a>
            <a href="/donate/">Donate</a>
            <a href="/adoption-process/">Adoption process</a>
            <a href="/faqs/">FAQs</a>
            <a href="/refunds/">Settling-in promise</a>
          </div>
        </div>
        <div class="drop">
          <button class="nav-link" aria-expanded="false">Available <span class="caret">▾</span></button>
          <div class="drop-panel">
            <a href="/dogs/">All cavoodles</a>
            <a href="/dogs/?sex=female">Female</a>
            <a href="/dogs/?sex=male">Male</a>
            <a href="/dogs/?status=reserved">Reserved</a>
          </div>
        </div>
        ${item("/foster/", "foster", "Foster")}
        ${item("/surrender/", "surrender", "Surrender")}
        ${item("/stories/", "stories", "Stories")}
        <div class="drop">
          <button class="nav-link" aria-expanded="false">Breed <span class="caret">▾</span></button>
          <div class="drop-panel">
            <a href="/breed/">Breed profile</a>
            <a href="/care/">Care guide</a>
            <a href="/health/">Health</a>
            <a href="/transport/">Transport</a>
          </div>
        </div>
        ${item("/volunteer/", "volunteer", "Volunteer")}
        ${item("/contact/", "contact", "Contact")}
      </nav>
      <div class="bar-actions">
        <button class="icon-btn" id="open-search" type="button" aria-label="Search dogs">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        </button>
        <a class="btn" href="/dogs/">Meet the dogs</a>
        <button class="nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="site-nav">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div>
  </header>
  <dialog class="search-dialog" id="search-dialog" aria-label="Search cavoodles">
    <form method="dialog"><button class="btn btn-ghost" style="float:right">Close</button></form>
    <h2 style="margin:0;font-size:28px">Find a cavoodle</h2>
    <input id="search-input" type="search" placeholder="Name, state, coat or sex" aria-label="Search">
    <div id="search-results"></div>
  </dialog>`;
};

const footer = () => `<footer class="site-footer">
  <div class="wrap foot-grid">
    <div>
      <h3>Wattleheart</h3>
      <p>A sample cavoodle rescue website for families across Australia. The dogs, fees and stories are examples. This is not a registered charity, and forms stay on your device.</p>
    </div>
    <div>
      <h3>Meet</h3>
      <ul>
        <li><a href="/dogs/">Available cavoodles</a></li>
        <li><a href="/adoption-process/">Adoption process</a></li>
        <li><a href="/apply/">Apply to adopt</a></li>
        <li><a href="/stories/">Success stories</a></li>
      </ul>
    </div>
    <div>
      <h3>Help</h3>
      <ul>
        <li><a href="/foster/">Foster</a></li>
        <li><a href="/surrender/">Surrender</a></li>
        <li><a href="/volunteer/">Volunteer</a></li>
        <li><a href="/donate/">Donate</a></li>
        <li><a href="/transport/">Transport</a></li>
      </ul>
    </div>
    <div>
      <h3>Learn</h3>
      <ul>
        <li><a href="/about/">About</a></li>
        <li><a href="/breed/">Breed profile</a></li>
        <li><a href="/care/">Care guide</a></li>
        <li><a href="/health/">Health</a></li>
        <li><a href="/faqs/">FAQs</a></li>
        <li><a href="/credits/">Photo credits</a></li>
      </ul>
    </div>
  </div>
  <div class="wrap legal">Sample site inspired by the layout of an Australian cavoodle adoption centre. Not affiliated with that organisation. Photos are used under their Wikimedia Commons licences.</div>
</footer>`;

const page = ({ title, description, active, body }) => `<!DOCTYPE html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Aboreto&family=Nunito:wght@400;600;700;800&family=Playfair+Display:ital,wght@0,500;0,600;1,500;1,600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/styles.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  ${nav(active)}
  <main id="main">${body}</main>
  ${footer()}
  <script src="/assets/dogs.js"></script>
  <script src="/assets/site.js"></script>
</body>
</html>`;

const dogCard = (dog) => `<a class="dog-card" href="/dogs/${dog.slug}/" data-sex="${dog.sex}" data-status="${dog.status}">
  <div class="photo">
    <img src="/assets/photos/${dog.photo}" alt="Meet ${esc(dog.name)}, a ${esc(dog.coat.toLowerCase())} cavoodle">
    <span class="ribbon${dog.status === "reserved" ? " reserved" : ""}">${dog.status === "reserved" ? "Reserved" : "Available"}</span>
  </div>
  <div class="body">
    <h3>Meet ${esc(dog.name)}</h3>
    <p class="price"><small>Adoption contribution</small>$${dog.fee}</p>
    <div class="tags">
      <span class="pill">${dog.sex === "female" ? "Female" : "Male"}</span>
      <span class="pill">${esc(dog.state)}</span>
      <span class="pill">${esc(dog.age)}</span>
    </div>
  </div>
</a>`;

const ready = dogs.filter((dog) => dog.status === "available").length;

const home = page({
  title: "Wattleheart Cavoodle Rescue",
  description: "A sample Australian cavoodle rescue. Meet dogs waiting for homes, and read how adoption, foster care and surrender work.",
  active: "home",
  body: `
  <section class="wrap hero">
    <div>
      <p class="eyebrow">Where second chances begin with love</p>
      <h1><em>Wattleheart</em><span class="line2">Cavoodle rescue</span></h1>
      <p class="lede">Cavoodles who need a calm next home, from Sydney sofas to Darwin shade. Meet the dogs, foster for a season, or help with the vet bill.</p>
      <div class="btn-row">
        <a class="btn" href="/dogs/">Meet your match</a>
        <a class="btn btn-ghost" href="/foster/">Foster a cavoodle</a>
      </div>
    </div>
    <div class="hero-photo">
      <img src="/assets/photos/hero.jpg" alt="A cream curly dog standing on green grass">
      <div class="hero-badge"><strong>${ready}</strong><span>ready for a home</span></div>
    </div>
  </section>
  <section class="section">
    <div class="wrap">
      <div class="section-head">
        <h2>Meet your perfect match</h2>
        <p>Each card is an example profile. The figure is an adoption contribution for care already given, not a shop price.</p>
      </div>
      <div class="dog-grid">${dogs.map(dogCard).join("")}</div>
    </div>
  </section>
  <section class="section" style="padding-top:0">
    <div class="wrap">
      <div class="section-head"><h2>Across Australia</h2><p>Foster homes in every state and territory keep dogs out of kennels while we look for the right family.</p></div>
      <div class="states">${["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"].map((s) => `<div class="state">${s}</div>`).join("")}</div>
    </div>
  </section>
  <section class="section" style="padding-top:10px">
    <div class="wrap stat-band">
      <div><b>${ready}</b></div>
      <div>
        <h2 style="margin:0 0 8px">Ready for a home today</h2>
        <p style="margin:0;color:var(--muted)">One more dog is reserved while a family completes their home visit. Numbers on this sample site are the dogs you can actually open, not a made-up tally.</p>
      </div>
    </div>
  </section>
  <section class="section section-band">
    <div class="wrap">
      <div class="section-head"><h2>Rescue. Rehome. Care. Teach.</h2><p>Four jobs, done in that order, so a dog is never listed before they are steady.</p></div>
      <div class="pillars">
        <article class="info-card"><div class="icon-blob">⌂</div><h3>Rescue</h3><p>We take cavoodles whose families can no longer cope, and dogs handed over by pounds when a curly coat is the clue.</p></article>
        <article class="info-card"><div class="icon-blob">♡</div><h3>Rehome</h3><p>Matching looks at your hours, your other pets, and the dog’s actual habits. A cute photo is not a match.</p></article>
        <article class="info-card"><div class="icon-blob">✚</div><h3>Care</h3><p>Vet checks, vaccines, microchips, parasite cover and a behaviour read come before any profile goes live.</p></article>
        <article class="info-card"><div class="icon-blob">✎</div><h3>Teach</h3><p>New families get a care sheet, a grooming plan, and a person to call during the first fortnight.</p></article>
      </div>
    </div>
  </section>
  <section class="section">
    <div class="wrap split">
      <img src="/assets/photos/play.jpg" alt="Two apricot cavoodles running on grass, one carrying a tennis ball">
      <div>
        <p class="eyebrow">How you can help</p>
        <h2>There is a place for you even if a dog is not moving in this month.</h2>
        <p>Foster carers, drivers, and people who can share a post all change what we can take on. Money covers the unglamorous part: dentals, desexing, and the crate in the back of a car.</p>
      </div>
    </div>
    <div class="wrap help-grid" style="margin-top:22px">
      ${[
        ["Surrender", "Life changed. We will take a cavoodle kindly and look for the next home without blame.", "/surrender/"],
        ["Adopt", "Read a profile, send an application, and meet the dog in their foster home.", "/dogs/"],
        ["Foster", "A few weeks of ordinary home life, with food and vet bills covered.", "/foster/"],
        ["Donate", "Choose an amount. This demo does not take a card payment.", "/donate/"],
        ["Volunteer", "Transport, admin, events, or photos. Say what you can actually do.", "/volunteer/"],
        ["Share", "Send a profile to someone who has been talking about a dog.", "/dogs/"]
      ].map(([title, copy, href]) => `<article class="info-card"><h3>${title}</h3><p>${copy}</p><a class="more" href="${href}">See how</a></article>`).join("")}
    </div>
  </section>
  <section class="section section-band">
    <div class="wrap">
      <div class="section-head"><h2>Adoption promise</h2><p>Six things every family should be able to count on before they say yes.</p></div>
      <div class="guarantee">
        ${[
          ["Healthy start", "A vet has seen the dog. Vaccines, microchip and parasite cover are done, or dated and written down."],
          ["Honest behaviour", "We say if they pull, chew, or need a quiet house. The foster notes travel with the dog."],
          ["A person afterwards", "The first two weeks include a check-in. You can call before a small worry becomes a return."],
          ["A clear process", "Application, chat, meet, home visit, then a contribution. No surprise fee at the door."],
          ["No impulse listing", "A dog is not published until they can cope with a visit. Puppies wait until the vet plan is set."],
          ["A match, not a sale", "We can say no when the home and the dog do not fit. That is the point of the application."]
        ].map(([title, copy]) => `<article class="plain-card"><h3>${title}</h3><p>${copy}</p></article>`).join("")}
      </div>
    </div>
  </section>
  <section class="section">
    <div class="wrap">
      <div class="section-head"><h2>Words from families</h2></div>
      <p class="sample-note">Sample quotes, written for this demo. They are not reviews of a real organisation.</p>
      <div class="quotes">
        <figure class="quote"><p>“They told us she needed a quiet evening routine. That was exactly what we could offer, and she slept through by the third night.”</p><footer>Amira Hassan <span>Adoption, sample</span></footer></figure>
        <figure class="quote"><p>“Fostering was two weeks and a lot of photos. Food arrived, the vet was already booked, and I was never left guessing.”</p><footer>Jonah Ellis <span>Foster care, sample</span></footer></figure>
        <figure class="quote"><p>“I drove a dog from Newcastle to Canberra. The handover notes were a page, not a rumour.”</p><footer>Priya Nair <span>Volunteer driver, sample</span></footer></figure>
      </div>
    </div>
  </section>
  <section class="section" style="padding-top:0">
    <div class="wrap-s">
      <div class="section-head"><h2>Questions people ask first</h2></div>
      <div class="faq">
        <details open><summary>How do I adopt?</summary><p>Start with <a href="/apply/">the application</a>. We read your hours, home and other pets, then invite you to meet one dog. There is a short settling-in period after they move in.</p></details>
        <details><summary>What does the contribution cover?</summary><p>Desexing where it is already done, microchip, vaccines, a vet check, parasite cover, and a small homecoming pack. It does not buy the dog.</p></details>
        <details><summary>Can I foster instead?</summary><p>Yes. Foster carers give a temporary home. We cover food and vet care and stay in touch until the dog moves on.</p></details>
        <details><summary>Where do the dogs come from?</summary><p>In this sample, the stories are examples of the usual paths: a family who cannot continue, a pound, or a move. Real rescues should be able to tell you the same in plain words.</p></details>
      </div>
    </div>
  </section>
  <section class="section" style="padding-top:0">
    <div class="wrap cta-band">
      <div>
        <h2>Join the work</h2>
        <p>Adopt, foster, drive, or send a contribution toward the next vet bill. Together is how a curly dog gets from a spare room to a last name.</p>
      </div>
      <div class="btn-row">
        <a class="btn" href="/apply/">Start an application</a>
        <a class="btn btn-ghost" href="/contact/">Ask a question</a>
      </div>
    </div>
  </section>`
});

const dogsPage = page({
  title: "Available cavoodles · Wattleheart",
  description: "Browse example cavoodles by sex and whether they are still available.",
  active: "dogs",
  body: `<section class="wrap page-hero">
    <p class="crumbs"><a href="/">Home</a> / Available</p>
    <h1>Available cavoodles</h1>
    <p class="lede">Filter by sex or by dogs who are already reserved. Open a profile to read the foster notes before you apply.</p>
  </section>
  <section class="section" style="padding-top:12px">
    <div class="wrap">
      <div class="filters">
        <button class="chip" type="button" data-filter="sex" data-value="all">All</button>
        <button class="chip" type="button" data-filter="sex" data-value="female">Female</button>
        <button class="chip" type="button" data-filter="sex" data-value="male">Male</button>
        <button class="chip" type="button" data-filter="status" data-value="all">Any status</button>
        <button class="chip" type="button" data-filter="status" data-value="available">Available</button>
        <button class="chip" type="button" data-filter="status" data-value="reserved">Reserved</button>
      </div>
      <p class="filter-count" data-filter-count></p>
      <div class="dog-grid" data-dog-grid>${dogs.map(dogCard).join("")}</div>
      <p class="empty hidden" data-filter-empty>No dog matches those filters. Clear one and look again.</p>
    </div>
  </section>`
});

const dogPage = (dog) => page({
  title: `Meet ${dog.name} · Wattleheart`,
  description: `${dog.name} is a ${dog.age} ${dog.sex} cavoodle in ${dog.state}. Adoption contribution $${dog.fee}.`,
  active: "dogs",
  body: `<section class="wrap page-hero">
    <p class="crumbs"><a href="/">Home</a> / <a href="/dogs/">Available</a> / ${esc(dog.name)}</p>
    <h1>Meet ${esc(dog.name)}</h1>
  </section>
  <section class="section" style="padding-top:8px">
    <div class="wrap profile">
      <div class="gallery">
        <img class="main" src="/assets/photos/${dog.gallery[0]}" alt="Meet ${esc(dog.name)}">
        ${dog.gallery.length > 1 ? `<div class="thumbs">${dog.gallery.map((src, i) => `<button type="button" data-src="/assets/photos/${src}" data-alt="Photo ${i + 1} of ${esc(dog.name)}" aria-pressed="${i === 0 ? "true" : "false"}" aria-label="Show photo ${i + 1}"><img src="/assets/photos/${src}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div>
        <p class="price"><small>Adoption contribution</small>$${dog.fee}</p>
        <div class="tags" style="margin-bottom:12px">
          <span class="pill">${dog.status === "reserved" ? "Reserved" : "Available"}</span>
          <span class="pill">${dog.sex === "female" ? "Female" : "Male"}</span>
          <span class="pill">${esc(dog.coat)}</span>
          <span class="pill">${esc(dog.state)}</span>
        </div>
        <p>${esc(dog.blurb)}</p>
        <div class="facts">
          <div class="fact"><span>Age</span>${esc(dog.age)}</div>
          <div class="fact"><span>Size</span>${esc(dog.size)}</div>
          <div class="fact"><span>In foster</span>${esc(dog.state)}</div>
          <div class="fact"><span>With others</span>${esc(dog.with)}</div>
        </div>
        <div class="included">
          <strong>Included before handover</strong>
          <ul>
            <li>Vet check and vaccine record</li>
            <li>Microchip, registered to the new family at handover</li>
            <li>Parasite cover for the month they leave</li>
            <li>${dog.slug === "lulu" ? "Desexing booked, and we keep that appointment" : "Desexing already done"}</li>
          </ul>
        </div>
        <div class="btn-row">
          ${dog.status === "reserved"
            ? `<a class="btn btn-ghost" href="/dogs/">See dogs who are free</a>`
            : `<a class="btn" href="/apply/?dog=${dog.slug}">Apply to adopt ${esc(dog.name)}</a>`}
          <a class="btn btn-line" href="/contact/">Ask about ${esc(dog.name)}</a>
        </div>
      </div>
    </div>
    <div class="wrap prose" style="margin-top:28px">
      <h2>Their story</h2>
      <p>${esc(dog.story)}</p>
      <h2>What they need next</h2>
      <p>${esc(dog.needs)}</p>
    </div>
  </section>
  <section class="section" style="padding-top:0">
    <div class="wrap">
      <div class="section-head"><h2>Other dogs</h2></div>
      <div class="dog-grid">${dogs.filter((other) => other.slug !== dog.slug).slice(0, 4).map(dogCard).join("")}</div>
    </div>
  </section>`
});

const formFields = (fields) => fields.map((field) => {
  const required = field.required === false ? "" : "required";
  const idAttr = field.id ? ` id="${field.id}"` : "";
  const control = field.type === "textarea"
    ? `<textarea name="${field.name}" ${required}${idAttr}></textarea>`
    : field.type === "select"
      ? `<select name="${field.name}" ${required}${idAttr}><option value="">Choose</option>${field.options.map((opt) => `<option${opt === field.value ? " selected" : ""}>${esc(opt)}</option>`).join("")}</select>`
      : `<input name="${field.name}" type="${field.type || "text"}" ${required}${idAttr}${field.value ? ` value="${esc(field.value)}"` : ""}>`;
  return `<label>${esc(field.label)}${control}<span class="field-error">${esc(field.error || "Please complete this.")}</span></label>`;
}).join("");

const simpleForm = (kind, fields, button) => `<form class="form" data-simple-form="${kind}">
  ${formFields(fields)}
  <button class="btn" type="submit">${button}</button>
</form>
<div class="success-box"><h3>Saved on this device</h3><p>Reference <strong data-ref></strong>. This sample site does not email anyone. Your note stays in this browser.</p></div>`;

const about = page({
  title: "About Wattleheart",
  description: "What this sample cavoodle rescue is, and what it is not.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / About</p><h1>About us</h1>
    <p class="lede">Wattleheart is a sample website in the shape of an Australian cavoodle rescue. It is not a registered charity, and it is not the organisation whose public site suggested the layout.</p>
  </section>
  <section class="section" style="padding-top:10px"><div class="wrap split">
    <img src="/assets/photos/couch.jpg" alt="A brown curly dog sitting on a grey couch">
    <div class="prose">
      <h2>Why a rescue site looks like this</h2>
      <p>Families need three things quickly: which dogs are actually free, what the fee covers, and how to offer a home without guessing the rules. The pages here follow that path. Home, available dogs, a profile, then an application.</p>
      <p>The dogs are example characters. The photographs are real cavoodles and cockapoos from Wikimedia Commons, credited on the <a href="/credits/">photo page</a>. Please do not treat a profile as a dog you can collect this week.</p>
      <h2>What we refuse to invent</h2>
      <p>There is no charity number, no tax deduction, and no card payment. A donation on this site is a rehearsal of the form, saved only in your browser.</p>
    </div>
  </div></section>`
});

const donate = page({
  title: "Donate · Wattleheart",
  description: "Choose a sample contribution. This demo does not take payment.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Donate</p><h1>Donate</h1>
    <p class="lede">Vet care is the bill that does not wait. On a real rescue this page would go to a bank or a payment provider. Here it only shows what a clear ask looks like.</p>
  </section>
  <section class="section" style="padding-top:8px"><div class="wrap two">
    <div class="prose">
      <h2>Where a gift would go</h2>
      <ul>
        <li>$40 covers a month of parasite treatment for one dog</li>
        <li>$90 covers a vaccine visit</li>
        <li>$250 puts a dent in desexing</li>
        <li>$600 is a dental, which older mouths often need before adoption</li>
      </ul>
      <p>Nothing on this page charges a card. Do not type a card number anywhere on this site.</p>
    </div>
    <div>
      <div class="form-note" style="margin-bottom:12px">Pick an amount, then save a sample pledge.</div>
      <div class="amounts" style="margin-bottom:12px">
        ${[40, 90, 250, 600].map((n) => `<button class="chip" type="button" data-amount="${n}" aria-pressed="false">$${n}</button>`).join("")}
      </div>
      ${simpleForm("donation", [
        { name: "amount", id: "donate-amount", label: "Amount in Australian dollars", type: "number", error: "Choose or type an amount." },
        { name: "name", label: "Your name" },
        { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." }
      ], "Save sample pledge")}
    </div>
  </div></section>`
});

const process = page({
  title: "Adoption process · Wattleheart",
  description: "The steps from application to a cavoodle settling in.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Adoption process</p><h1>Adoption process</h1>
    <p class="lede">Slow on purpose. A cavoodle can live fifteen years, and the wrong week ruins the next fourteen.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap card-grid">
    ${[
      ["1. Apply", "Tell us about your home, hours, and the dog you have in mind. The form on this site stays in your browser."],
      ["2. A conversation", "We ask about the boring parts: alone time, stairs, landlords, and who walks the dog when you are away."],
      ["3. Meet in foster", "You visit the dog where they live now, not in a noisy lineup. Bring the people who will live with them."],
      ["4. Home visit", "A volunteer looks at fencing, pools, and where the dog will sleep. Flaws can be fixed. Surprises cannot."],
      ["5. Contribution and paperwork", "You pay the care contribution, sign the agreement, and we update the microchip."],
      ["6. Settling in", "Two weeks of ordinary life. If it is not working, we take the dog back and return the contribution."]
    ].map(([title, copy]) => `<article class="plain-card"><h3>${title}</h3><p>${copy}</p></article>`).join("")}
  </div>
  <div class="wrap" style="margin-top:22px"><a class="btn" href="/apply/">Start the application</a></div>
  </section>`
});

const faqs = page({
  title: "FAQs · Wattleheart",
  description: "Answers about adoption fees, fostering, apartments and support.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / FAQs</p><h1>Frequently asked questions</h1></section>
  <section class="section" style="padding-top:8px"><div class="wrap-s faq">
    ${[
      ["What is a cavoodle?", "A cross between a Cavalier King Charles Spaniel and a Poodle. Coats vary from wavy to tight curls. They are companion dogs, usually toy or small, and they need brushing. They are not a pedigree breed with a single official standard."],
      ["Can I adopt if I live in an apartment?", "Yes, if the dog’s exercise fits the building. Scout needs real walks. Pippa needs quiet. The profile says which is which. A landlord’s written yes is part of the application."],
      ["What does fostering involve?", "A temporary home, photos, and notes on how the dog lives. We supply food and pay the vet. You supply the sofa and the routine. Stays run from a fortnight to a few months."],
      ["Do you take dogs from pounds?", "A real rescue of this kind usually does, along with private surrenders. On this sample site the stories are illustrations of those paths."],
      ["Are donations tax deductible?", "Not here. This site is not a charity. A real organisation should show its registration before it asks for a deductible gift."],
      ["What if the match fails?", "Read the settling-in promise. Within 14 days the dog can come back and the contribution is returned."],
      ["Do you ship a dog like a parcel?", "No. Transport is a planned handover between people, with water, breaks and a named receiver. See the transport page."]
    ].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}
  </div></section>`
});

const foster = page({
  title: "Foster a cavoodle · Wattleheart",
  description: "Offer a short-term home. Food and vet care are covered in this example.",
  active: "foster",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Foster</p><h1>Foster a cavoodle</h1>
    <p class="lede">Foster care is the difference between a kennel and a dog who knows what a kitchen sounds like. You do not have to keep them.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap two">
    <div class="prose">
      <h2>What you provide</h2>
      <ul><li>A safe sleep spot and a fenced area, or a plan for leash walks only</li><li>Company, house training, and a few photos a week</li><li>Honest notes: barking, chewing, cat chasing, fear of brooms</li></ul>
      <h2>What we provide</h2>
      <ul><li>Food, a lead, and a crate if you need one</li><li>Vet bills and a person to call</li><li>The next home, so you are not left holding the decision forever</li></ul>
      <p>Many foster carers fall in love. That is allowed. You can apply to adopt the dog you are keeping, and we still check that the match is fair.</p>
    </div>
    <div>
      ${simpleForm("foster", [
        { name: "name", label: "Your name" },
        { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." },
        { name: "phone", label: "Phone", type: "tel", error: "Enter a phone number with at least 8 digits." },
        { name: "state", label: "State or territory", type: "select", options: ["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"] },
        { name: "home", label: "House, apartment, or other", type: "select", options: ["House", "Apartment", "Other"] },
        { name: "note", label: "Who lives with you, and any pets", type: "textarea" }
      ], "Offer to foster")}
    </div>
  </div></section>`
});

const surrender = page({
  title: "Surrender your cavoodle · Wattleheart",
  description: "A respectful path when you can no longer keep your cavoodle.",
  active: "surrender",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Surrender</p><h1>Rehome your cavoodle</h1>
    <p class="lede">If you cannot keep them, the kindest next step is a planned handover, not a roadside ad. Tell us the truth about behaviour. It helps the next family.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap prose" style="margin-bottom:18px">
    <p>We ask for vaccine history, bite history, and whether they can be with children or cats. A dog with a hard story can still be rehomed. A dog with a hidden story comes back.</p>
  </div>
  <div class="wrap" style="max-width:720px">
    ${simpleForm("surrender", [
      { name: "name", label: "Your name" },
      { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." },
      { name: "phone", label: "Phone", type: "tel", error: "Enter a phone number with at least 8 digits." },
      { name: "dog", label: "Your dog’s name and age" },
      { name: "state", label: "Where you are", type: "select", options: ["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"] },
      { name: "reason", label: "What changed, and anything a new family must know", type: "textarea" }
    ], "Ask about surrender")}
  </div></section>`
});

const stories = page({
  title: "Success stories · Wattleheart",
  description: "Sample stories of cavoodles settling into new homes.",
  active: "stories",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Stories</p><h1>Success stories</h1>
    <p class="lede">Three sample endings. The photographs are commons images of real dogs, used here as illustrations, not as records of these fictional adoptions.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap card-grid three">
    <article class="plain-card"><img src="/assets/photos/hugo.jpg" alt="Cream dog sitting on grass with a happy face" style="border-radius:16px;height:220px;width:100%;object-fit:cover"><h3>Comet in Adelaide</h3><p>Comet needed a second walk or he redesigned the cushions. His new family added a dawn loop along the river. The cushions survived.</p></article>
    <article class="plain-card"><img src="/assets/photos/couch.jpg" alt="Brown curly dog relaxed on a couch" style="border-radius:16px;height:220px;width:100%;object-fit:cover"><h3>Mabel’s couch</h3><p>Mabel was returned once, from a house that wanted a jogging partner. The next home wanted a shadow. She chose the left cushion and stayed.</p></article>
    <article class="plain-card"><img src="/assets/photos/play.jpg" alt="Two cavoodles playing on grass" style="border-radius:16px;height:220px;width:100%;object-fit:cover"><h3>A bonded pair</h3><p>Two young dogs arrived together and left together. Splitting them would have been tidier for the waiting list and worse for the dogs.</p></article>
  </div></section>`
});

const refunds = page({
  title: "Settling-in promise · Wattleheart",
  description: "What happens if an adoption does not work in the first two weeks.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Settling-in promise</p><h1>Settling-in promise</h1></section>
  <section class="section" style="padding-top:8px"><div class="wrap-s prose">
    <p>For 14 days after handover you can bring the dog back. We return the adoption contribution once the dog is home with us and a vet confirms they were not injured in your care. Ordinary worry is not a reason we keep the money.</p>
    <h2>What we ask of you</h2>
    <ul>
      <li>Call us before you decide. Many first weeks look like failure and are just a new house.</li>
      <li>Do not rehome the dog yourself, sell them, or pass them to a friend.</li>
      <li>Keep the microchip details accurate while you decide.</li>
    </ul>
    <h2>What we do not refund</h2>
    <p>Travel you booked, food you bought, or a contribution after the 14 days. After that the agreement stands, and we still answer the phone.</p>
    <p>This is a sample policy for the demo, not legal advice and not a contract with a real rescue.</p>
  </div></section>`
});

const breed = page({
  title: "Cavoodle breed profile · Wattleheart",
  description: "A plain guide to cavoodle size, coat, temperament and daily care.",
  active: "breed",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Breed</p><h1>Breed profile</h1>
    <p class="lede">Cavoodles are companion crosses: Cavalier King Charles Spaniel and Poodle. Expect a person-shaped dog. Expect brushing.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap prose">
    <h2>Size and coat</h2>
    <p>Most family cavoodles are toy or small. A curly coat mats if it is ignored, especially behind the ears and in the armpits. A wavy coat still needs a comb, just less often. Book a groomer before you bring the dog home, not after the first mat.</p>
    <h2>Temperament</h2>
    <p>They usually want to be in the room with you. That makes them lovely household dogs and poor candidates for a backyard they only visit at dinner. Some are bold, some are careful with strangers. The profile is more useful than the breed label.</p>
    <h2>Not a low-care dog</h2>
    <p>“Hypoallergenic” is a hope, not a promise. No dog is shed-free for every allergic person. Spend an afternoon with the actual dog before you decide your sinuses can live with them.</p>
    <p><a href="/care/">Read the care guide</a> or <a href="/health/">the health notes</a>.</p>
  </div></section>`
});

const care = page({
  title: "Cavoodle care guide · Wattleheart",
  description: "Everyday care for a cavoodle: grooming, exercise, food and time alone.",
  active: "breed",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Care guide</p><h1>Care guide</h1></section>
  <section class="section" style="padding-top:8px"><div class="wrap-s prose">
    <h2>Grooming</h2>
    <p>Brush to the skin with a slicker and a metal comb several times a week. Check ears, because floppy ears stay damp. Keep nails short enough to hear them on the floor only faintly. A full groom every six to eight weeks suits most coats.</p>
    <h2>Exercise</h2>
    <p>Two walks and a play session fit most adult cavoodles. Puppies need shorter bursts and more sleep than people expect. A tired dog is not a dog who was run until they collapsed.</p>
    <h2>Food and teeth</h2>
    <p>Feed the amount on the pack for their weight, split across the day, and adjust if they gain. Daily tooth brushing prevents the dental that costs more than a year of food. Start with a finger and a dog toothpaste.</p>
    <h2>Time alone</h2>
    <p>Teach alone time in minutes, then an hour, before you try a work day. A cavoodle left for ten hours in a new house will invent a hobby you will not like.</p>
    <p>This is general care, not a plan for a sick dog. If they stop eating, vomit more than once, or seem in pain, call a vet.</p>
  </div></section>`
});

const health = page({
  title: "Health and wellbeing · Wattleheart",
  description: "What a cavoodle adoption should already include, and when to call a vet.",
  active: "breed",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Health</p><h1>Health and wellbeing</h1></section>
  <section class="section" style="padding-top:8px"><div class="wrap-s prose">
    <p>Before a dog leaves us, the file should show a vet check, a microchip, core vaccines, and parasite cover. Desexing is done unless a vet has dated a reason to wait, as with Lulu.</p>
    <h2>Watch points in this cross</h2>
    <p>Cavaliers can pass on heart and eye issues. Poodles can pass on knee and eye issues. A cross is not a shield. Ask what the parents were tested for, and budget for a vet who will listen later, not only on day one.</p>
    <h2>Call a vet the same day if</h2>
    <ul>
      <li>They cannot keep water down, or they are limp and quiet</li>
      <li>Gums look pale or blue, or breathing is hard</li>
      <li>There is blood, a bloated belly, or a possible poison</li>
    </ul>
    <p>This page is not a diagnosis. It is the standard a rescue should meet before it publishes a dog.</p>
  </div></section>`
});

const volunteer = page({
  title: "Volunteer · Wattleheart",
  description: "Offer time for transport, admin, events or photos.",
  active: "volunteer",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Volunteer</p><h1>Volunteer with us</h1>
    <p class="lede">We need people more than we need slogans. Drivers, inbox help, and someone who can take a clear photo of a dog in daylight.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap" style="max-width:720px">
    ${simpleForm("volunteer", [
      { name: "name", label: "Your name" },
      { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." },
      { name: "phone", label: "Phone", type: "tel", error: "Enter a phone number with at least 8 digits." },
      { name: "state", label: "State or territory", type: "select", options: ["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"] },
      { name: "skill", label: "How you can help", type: "select", options: ["Driving between towns", "Admin and email", "Events", "Photography", "Something else"] },
      { name: "note", label: "Days you are actually free", type: "textarea" }
    ], "Offer your time")}
  </div></section>`
});

const transport = page({
  title: "Transport · Wattleheart",
  description: "How a cavoodle travels between states without being treated like freight.",
  active: "breed",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Transport</p><h1>Transport</h1></section>
  <section class="section" style="padding-top:8px"><div class="wrap-s prose">
    <p>A dog moving from Darwin to Melbourne is a planned day, not a checkout option. We use volunteer drivers for shorter hops and a pet transport service when the distance needs overnight stops.</p>
    <h2>What the family does</h2>
    <ul>
      <li>Confirm who will meet the dog, with a phone that is switched on</li>
      <li>Have water, a familiar cloth, and the first night’s plan ready</li>
      <li>Pay the transport quote before the dog leaves, separate from the adoption contribution</li>
    </ul>
    <h2>What we do</h2>
    <p>We do not hand a dog to a stranger in a car park without a name on the form. Breaks, water, and a temperature check are part of the run. If the weather is extreme, the date moves.</p>
  </div></section>`
});

const contact = page({
  title: "Contact · Wattleheart",
  description: "Send a question. On this sample site it stays in your browser.",
  active: "contact",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Contact</p><h1>Contact us</h1>
    <p class="lede">Ask about a dog, a foster place, or a talk for your workplace. This demo keeps the message on your device instead of sending it.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap two">
    <div>
      ${simpleForm("contact", [
        { name: "name", label: "Your name" },
        { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." },
        { name: "topic", label: "Topic", type: "select", options: ["A dog", "Fostering", "Surrender", "Volunteering", "Something else"] },
        { name: "message", label: "Message", type: "textarea" }
      ], "Save message")}
    </div>
    <div class="plain-card">
      <h3>Saved on this device</h3>
      <div id="saved-enquiries"></div>
      <p>Hello line for the sample: hello@wattleheart.example. That address is not monitored.</p>
    </div>
  </div></section>`
});

const apply = page({
  title: "Apply to adopt · Wattleheart",
  description: "A four-step sample adoption application.",
  active: "dogs",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/dogs/">Available</a> / Apply</p><h1>Adoption application</h1>
    <p class="lede">Four short steps. You can go back. Nothing is sent to a rescue. The reference number is only for this browser.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap" style="max-width:760px">
    <div class="steps">
      <button class="step-dot" type="button" data-goto="0">1. You</button>
      <button class="step-dot" type="button" data-goto="1">2. Home</button>
      <button class="step-dot" type="button" data-goto="2">3. The dog</button>
    </div>
    <form class="form" id="apply-form">
      <div data-step>
        <div class="grid-2">
          ${formFields([
            { name: "name", label: "Your name" },
            { name: "email", label: "Email", type: "email", error: "Enter an email like name@example.com." },
            { name: "phone", label: "Phone", type: "tel", error: "Enter a phone number with at least 8 digits." },
            { name: "state", label: "State or territory", type: "select", options: ["NSW","VIC","QLD","WA","SA","TAS","ACT","NT"] }
          ])}
        </div>
        <button class="btn" type="button" data-next>Next: your home</button>
      </div>
      <div data-step class="hidden">
        ${formFields([
          { name: "home", label: "House or apartment", type: "select", options: ["House with a yard", "House, no yard", "Apartment", "Other"] },
          { name: "yard", label: "Is the outdoor area fenced?", type: "select", options: ["Fully fenced", "Partly fenced", "No yard, walks only"] },
          { name: "pets", label: "Other pets at home", error: "Tell us about other pets, or write none." },
          { name: "children", label: "Children at home, and their ages", error: "Tell us about children, or write none." }
        ])}
        <div class="btn-row"><button class="btn btn-ghost" type="button" data-prev>Back</button><button class="btn" type="button" data-next>Next: the dog</button></div>
      </div>
      <div data-step class="hidden">
        ${formFields([
          { name: "dog", label: "Which cavoodle", type: "select", options: dogs.filter((d) => d.status === "available").map((d) => d.name), value: "" },
          { name: "why", label: "Why this dog, and why now", type: "textarea" },
          { name: "alone", label: "How many hours will they be alone on a work day?", type: "select", options: ["Under 2", "2 to 4", "4 to 6", "More than 6"] }
        ])}
        <div class="btn-row"><button class="btn btn-ghost" type="button" data-prev>Back</button><button class="btn" type="submit">Save application</button></div>
      </div>
    </form>
    <div class="success-box" id="apply-success">
      <h3>Application saved</h3>
      <p>Reference <strong data-ref></strong>.</p>
      <p data-summary></p>
      <p>On a real rescue, the next step would be a phone call. Here, you can open another dog or read the <a href="/adoption-process/">process</a> again.</p>
    </div>
  </div></section>
  <script>
    const params = new URLSearchParams(location.search);
    const slug = params.get("dog");
    const dogs = ${JSON.stringify(dogs.map((d) => ({ slug: d.slug, name: d.name, status: d.status })))};
    const match = dogs.find((dog) => dog.slug === slug && dog.status === "available");
    if (match) {
      const select = document.querySelector("#apply-form select[name=dog]");
      if (select) {
        [...select.options].forEach((opt) => { if (opt.textContent === match.name) opt.selected = true; });
      }
    }
  </script>`
});

const creditsPage = page({
  title: "Photo credits · Wattleheart",
  description: "Wikimedia Commons credits for the dog photographs.",
  active: "about",
  body: `<section class="wrap page-hero"><p class="crumbs"><a href="/">Home</a> / Credits</p><h1>Photo credits</h1>
    <p class="lede">Dog photographs are from Wikimedia Commons. Profiles are fictional and are not claims about the dogs in the pictures.</p></section>
  <section class="section" style="padding-top:8px"><div class="wrap prose"><ul>
    ${credits.map(([file, artist, licence, url]) => `<li><a href="${url}">${esc(file)}</a> by ${esc(artist)}, ${esc(licence)}.</li>`).join("")}
  </ul></div></section>`
});

const files = {
  "index.html": home,
  "dogs/index.html": dogsPage,
  "about/index.html": about,
  "donate/index.html": donate,
  "adoption-process/index.html": process,
  "faqs/index.html": faqs,
  "foster/index.html": foster,
  "surrender/index.html": surrender,
  "stories/index.html": stories,
  "refunds/index.html": refunds,
  "breed/index.html": breed,
  "care/index.html": care,
  "health/index.html": health,
  "volunteer/index.html": volunteer,
  "transport/index.html": transport,
  "contact/index.html": contact,
  "apply/index.html": apply,
  "credits/index.html": creditsPage
};

for (const dog of dogs) files[`dogs/${dog.slug}/index.html`] = dogPage(dog);

const publicDogs = dogs.map(({ slug, name, sex, status, fee, age, coat, state, photo }) => ({ slug, name, sex, status, fee, age, coat, state, photo }));
writeFileSync(join(root, "assets/dogs.js"), `window.WATTLE_DOGS = ${JSON.stringify(publicDogs)};\n`);

for (const [rel, html] of Object.entries(files)) {
  const dest = join(root, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, html);
}

console.log(`Wrote ${Object.keys(files).length} pages`);
