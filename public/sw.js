// Fintex Capital service worker.
// - /assets/* (hashed, immutable) and icons: cache first.
// - Pages: network first, last good copy or the offline page when the network is down.
// - Market data, server functions, uploads and every non-GET request: network only, never cached.
const VERSION = "fintex-v2";
// Hashed bundles of past deployments are dropped beyond this many entries (oldest first).
const STATIC_LIMIT = 160;
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/favicon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)));
});

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.length - STATIC_LIMIT;
  for (let index = 0; index < extra; index += 1) await cache.delete(keys[index]);
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

const NEVER_CACHE = /^\/(api\/|_serverFn|_server|cdn-cgi\/)/;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || NEVER_CACHE.test(url.pathname)) return;

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone()).then(() => trim(cache)).catch(() => {});
        return response;
      })
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // Only public pages are kept for offline use; signed-in pages carry personal data.
          const publicPage = ["/", "/accounts", "/markets", "/platforms"].includes(url.pathname);
          if (response.ok && publicPage) (await caches.open(PAGE_CACHE)).put(request, response.clone());
          return response;
        } catch {
          return (await caches.match(request)) || (await caches.match("/offline.html"));
        }
      })()
    );
  }
});
