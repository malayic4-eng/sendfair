// Website photos: high-resolution Unsplash photos (list in data/site-photos.json), served from our own
// address as /img/<id>-<shape>-<width>.webp. The Worker fetches each size once from Unsplash's image
// service, then Cloudflare keeps it cached, so visitors only ever connect to sendfair.africa.
// Shared by scripts/build.mjs (the <img> markup) and src/worker.js (the /img/ route).

// Widths offered to the browser; it picks the smallest one that is sharp on the visitor's screen
// (a phone loads 800 px, a laptop 1600–1920 px, a large 4K/Retina screen up to 2560 px).
export const WIDTHS = [480, 800, 1200, 1600, 1920, 2560];
// Shapes: "wide" for page banners (16:9), "card" for the small pictures on the homepage (4:3).
export const SHAPES = { wide: 9 / 16, card: 3 / 4 };
export const QUALITY = 82;

export function imgPath(id, shape, w) { return `/img/${id}-${shape}-${w}.webp`; }

// The Unsplash URL for one size of one photo. Centre crop to the shape; WebP at high quality.
export function sourceUrl(photo, shape, w) {
  const h = Math.round(w * SHAPES[shape]);
  return `${photo.src}?w=${w}&h=${h}&fit=crop&fm=webp&q=${QUALITY}`;
}

// Parses /img/<id>-<shape>-<width>.webp. Only photos on the list and the widths above are served,
// so the route can't be used to fetch anything else.
export function parseImgPath(pathname, list) {
  const m = /^\/img\/([A-Za-z0-9_-]{6,20})-(wide|card)-(\d{3,4})\.webp$/.exec(pathname);
  if (!m) return null;
  const photo = (list.photos || {})[m[1]];
  const w = Number(m[3]);
  if (!photo || !WIDTHS.includes(w)) return null;
  return { id: m[1], photo, shape: m[2], w };
}

// <img> markup with a srcset of every width. `sizes` tells the browser how wide it will be shown.
export function imgTag(id, shape, { alt, sizes, eager = false }) {
  const url = (w) => imgPath(id, shape, w);
  const w = 1600, h = Math.round(w * SHAPES[shape]);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  return `<img src="${url(1200)}" srcset="${WIDTHS.map((x) => `${url(x)} ${x}w`).join(", ")}" sizes="${esc(sizes)}" width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}
