// Service worker: makes the app open and work with no network.
// It finds what to cache by crawling the exported pages, so it needs no build step.
const CACHE = "pinball-v1";
const BASE = new URL("./", self.location).pathname; // "/" or "/sub-path/"
const PAGES = ["", "games/", "report/", "data/"].map((p) => BASE + p);
const EXTRA = ["manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"].map((p) => BASE + p);
const RSC = ["index.txt", "__next._full.txt", "__next._tree.txt", "__next.__PAGE__.txt"];
const ASSET = /(?:\/_next\/|\b)static\/(?:chunks|media|css)\/[A-Za-z0-9._~\/-]+\.(?:js|css|woff2)/g;

const isStatic = (pathname) => pathname.startsWith(BASE + "_next/static/");

/** Fetches pages, then every script and stylesheet they (transitively) mention. */
async function precache() {
  const cache = await caches.open(CACHE);
  const seen = new Set();
  const queue = [...PAGES, ...EXTRA, ...PAGES.flatMap((p) => RSC.map((f) => p + f))];
  while (queue.length > 0) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    try {
      let res = isStatic(path) ? await cache.match(path) : undefined; // hashed files never change
      if (!res) {
        res = await fetch(path, { cache: "no-cache" });
        if (!res.ok) continue;
        await cache.put(path, res.clone());
      }
      const type = res.headers.get("content-type") || "";
      if (!/html|javascript|text\/plain|x-component/.test(type)) continue;
      const text = await res.clone().text();
      for (const m of text.match(ASSET) || []) {
        queue.push(BASE + "_next/" + m.slice(m.indexOf("static/")));
      }
    } catch {
      // Offline or a missing optional file: keep whatever is already cached.
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("pinball-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks for a refresh on every online start, so a new deploy is fully cached.
self.addEventListener("message", (event) => {
  if (event.data === "precache") event.waitUntil(precache());
});

// A cached response carries its own URL, which would replace the one the page asked for
// (dropping worker bootstrap params in the query or hash). Hand back a URL-less copy.
const copy = (res) => new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only same-origin GETs are handled. API calls (Supabase) always go to the network.
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (isStatic(url.pathname)) {
        const hit = await cache.match(url.pathname);
        if (hit) return copy(hit);
      }
      try {
        const res = await fetch(req);
        if (res.ok) await cache.put(url.pathname, res.clone());
        return res;
      } catch (err) {
        const hit = (await cache.match(url.pathname)) || (req.mode === "navigate" ? await cache.match(BASE) : undefined);
        if (hit) return copy(hit);
        throw err;
      }
    })(),
  );
});
