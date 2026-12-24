// A page asks for /assets/style.css?v=<first 10 hex of the file's SHA-256>, and that URL is cached
// for a year. While a deploy rolls out, the new page can be served a moment before the new file, so a
// cache could keep the old file under the new ?v= for a year (it happened on 24 Dec 2026). So the
// worker checks the bytes against ?v=: a match keeps the year-long cache, a mismatch is sent with
// no-store, so nothing keeps it and the next request gets the right file.
export async function versionedAsset(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  const v = url.searchParams.get("v");
  if (!v || !res.ok || request.method !== "GET") return res;
  const body = await res.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  const hex = Array.from(digest.slice(0, 5), (b) => b.toString(16).padStart(2, "0")).join("");
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  if (hex !== v.toLowerCase()) {
    headers.set("Cache-Control", "no-store");
    headers.set("X-SendFair-Asset", "version-mismatch");
  }
  return new Response(body, { status: res.status, headers });
}
