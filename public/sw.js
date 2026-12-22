/* DitsLys service worker.
 *
 * Versioned by the ?v= query it is registered with (set per build), so every
 * deploy installs a new worker. The new worker waits until the app asks it to
 * take over, so an update never reloads the page in the middle of a song.
 *
 * Caching rules (GET, same-origin only):
 *  - page navigations: network first, fall back to the cached app shell, then /offline.html
 *  - /_next/static/*, /icons/*, /splash/*, fonts: cache first (file names are content-hashed)
 *  - /api/thumb (artwork proxy): stale-while-revalidate, capped
 *  - read-only music data APIs: network first with a short timeout, cached copy when offline, capped
 *  - everything else (other APIs, YouTube iframe/audio, cross-origin, range requests): not touched
 */

const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const PREFIX = "ditslys-";
const SHELL = `${PREFIX}shell-${VERSION}`;
const STATIC = `${PREFIX}static-${VERSION}`;
const IMAGES = `${PREFIX}images`;
const DATA = `${PREFIX}data`;

const PRECACHE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

const DATA_APIS = ["/api/home", "/api/charts", "/api/browse", "/api/related", "/api/lyrics", "/api/search", "/api/next", "/api/audius"];
const LIMITS = { [IMAGES]: 300, [DATA]: 80 };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) =>
      // Precache the essentials; the "/" shell is cached on first successful visit.
      cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" })))
    )
  );
  // No skipWaiting() here: the page shows "update available" and decides when.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, STATIC, IMAGES, DATA]);
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && !keep.has(k)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (e) {
          /* not supported */
        }
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  // The page sends the assets it already loaded before this worker controlled it,
  // so the app shell also works offline after the very first visit.
  if (event.data && event.data.type === "CACHE_URLS" && Array.isArray(event.data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(STATIC);
        await Promise.all(
          event.data.urls
            .filter((u) => {
              try {
                const url = new URL(u, self.location.origin);
                return url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");
              } catch (e) {
                return false;
              }
            })
            .map((u) => cache.add(u).catch(() => {}))
        );
        const shell = await caches.open(SHELL);
        if (!(await shell.match("/"))) await shell.add("/").catch(() => {});
      })()
    );
  }
  if (event.data && event.data.type === "GET_VERSION" && event.ports[0]) event.ports[0].postMessage(VERSION);
});

async function trim(cacheName) {
  const max = LIMITS[cacheName];
  if (!max) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
}

function cacheable(res) {
  return res && res.ok && res.status === 200 && res.type === "basic";
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

async function handleNavigation(event) {
  const cache = await caches.open(SHELL);
  try {
    const preload = event.preloadResponse ? await event.preloadResponse : null;
    const res = preload || (await withTimeout(fetch(event.request), 8000));
    // Keep a copy of the app shell (all views are the same page with ?v= params).
    if (cacheable(res)) cache.put("/", res.clone());
    return res;
  } catch (e) {
    const shell = await cache.match("/");
    if (shell) return shell;
    const offline = await cache.match("/offline.html");
    return offline || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (cacheable(res)) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  const network = fetch(event.request)
    .then((res) => {
      if (cacheable(res)) {
        cache.put(event.request, res.clone()).then(() => trim(cacheName));
      }
      return res;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(network);
    return hit;
  }
  const res = await network;
  return res || new Response("", { status: 504 });
}

async function networkFirstData(event) {
  const cache = await caches.open(DATA);
  try {
    const res = await withTimeout(fetch(event.request), 10000);
    if (cacheable(res)) {
      event.waitUntil(cache.put(event.request, res.clone()).then(() => trim(DATA)));
    }
    return res;
  } catch (e) {
    const hit = await cache.match(event.request);
    if (hit) {
      // Mark so the UI could tell it's offline data if it wants to.
      const headers = new Headers(hit.headers);
      headers.set("X-DitsLys-Offline", "1");
      return new Response(await hit.blob(), { status: 200, headers });
    }
    return new Response(JSON.stringify({ error: "Kamu sedang offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // YouTube, audio, fonts from CDNs: untouched

  if (req.mode === "navigate") {
    event.respondWith(handleNavigation(event));
    return;
  }

  const p = url.pathname;
  if (p.startsWith("/_next/static/") || p.startsWith("/icons/") || p.startsWith("/splash/") || /\.(woff2?|ttf)$/.test(p)) {
    event.respondWith(cacheFirst(req, STATIC));
    return;
  }
  if (p === "/api/thumb") {
    event.respondWith(staleWhileRevalidate(event, IMAGES));
    return;
  }
  if (DATA_APIS.includes(p)) {
    event.respondWith(networkFirstData(event));
    return;
  }
  // Everything else goes straight to the network.
});
