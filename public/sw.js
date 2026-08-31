/**
 * sw.js — UrMate Service Worker
 *
 * Strategy:
 *   App shell assets  → Cache-first (serve from cache, update in background)
 *   API routes        → Network-only (always require live connection)
 *   Google/Firebase   → Network-only (third-party, no caching)
 *
 * Bump CACHE_VERSION when deploying updated assets so stale caches are cleared.
 */

const CACHE_VERSION = "urmate-v2";
const OFFLINE_URL   = "/offline.html";

// App shell — everything needed to render the UI without a network request.
const APP_SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/script.js",
  "/auth.js",
  "/firebase-config.js",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  OFFLINE_URL,
];

// ── Install ───────────────────────────────────────────────────────────────────
// Pre-cache the app shell when the service worker is first installed.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      // Cache core assets atomically; icons and offline page are best-effort.
      const coreAssets = APP_SHELL.filter(
        (url) => !url.startsWith("/icons/") && url !== OFFLINE_URL
      );
      return cache.addAll(coreAssets).then(() =>
        Promise.allSettled(
          [OFFLINE_URL, ...APP_SHELL.filter((u) => u.startsWith("/icons/"))]
            .map((url) => cache.add(url).catch(() => {}))
        )
      );
    })
  );
  // Activate immediately without waiting for old tabs to close.
  self.skipWaiting();
});

// ── Activate ──────────────────────────────────────────────────────────────────
// Remove caches from previous versions.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  // Take control of all open tabs immediately.
  self.clients.claim();
});

// ── Fetch ─────────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only intercept same-origin GET requests that are not API calls.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return; // let the browser handle it normally
  }

  // Cache-first for app shell assets, with stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        // Return cached version and refresh in the background.
        fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              const clone = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
            }
          })
          .catch(() => {}); // ignore network errors on background refresh

        return cached;
      }

      // Not in cache — fetch from network and cache the result.
      return fetch(request)
        .then((response) => {
          if (!response || response.status !== 200) return response;
          const clone = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(async () => {
          // Network failed and nothing cached — serve offline page for navigation.
          if (request.mode === "navigate") {
            const offlinePage = await caches.match(OFFLINE_URL);
            if (offlinePage) return offlinePage;
          }
          // For non-navigation requests just let it fail naturally.
          return new Response("", { status: 503, statusText: "Service Unavailable" });
        });
    })
  );
});
