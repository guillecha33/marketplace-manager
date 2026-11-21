/**
 * Service Worker — Marketplace Manager Disfraces Mary
 *
 * Estrategias de caché:
 *  - API (/api/)          → Network Only (nunca caché)
 *  - _next/static/        → Cache First  (assets versionados, muy larga vida)
 *  - Imágenes / iconos    → Cache First  (30 días)
 *  - Páginas (navigate)   → Network First con fallback a /offline.html
 */

const CACHE_VERSION = "v2";
const STATIC_CACHE  = `marketplace-static-${CACHE_VERSION}`;
const PAGES_CACHE   = `marketplace-pages-${CACHE_VERSION}`;
const IMAGES_CACHE  = `marketplace-images-${CACHE_VERSION}`;

const OFFLINE_URL = "/offline.html";

// Assets que se pre-cachean en el install
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/logo-dm.png",
  "/icon192.png",
  "/icon512.png",
];

// ─── INSTALL ─────────────────────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// ─── ACTIVATE ────────────────────────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  const validCaches = [STATIC_CACHE, PAGES_CACHE, IMAGES_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !validCaches.includes(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ─── FETCH ───────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Solo manejar mismo origen + GET
  if (url.origin !== self.location.origin) return;
  if (request.method !== "GET") return;

  // ── API: nunca cachear ──────────────────────────────────────────────────
  if (url.pathname.startsWith("/api/")) return;

  // ── Next.js static (_next/static/): Cache First ─────────────────────────
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // ── Imágenes: Cache First (30 días) ────────────────────────────────────
  if (
    request.destination === "image" ||
    /\.(png|jpg|jpeg|webp|svg|gif|ico)(\?.*)?$/.test(url.pathname)
  ) {
    event.respondWith(cacheFirstWithExpiry(request, IMAGES_CACHE, 30));
    return;
  }

  // ── Páginas (navigate): Network First con fallback offline ─────────────
  if (request.mode === "navigate") {
    event.respondWith(networkFirstWithOfflineFallback(request));
    return;
  }

  // ── Resto: Network First ────────────────────────────────────────────────
  event.respondWith(networkFirst(request, PAGES_CACHE));
});

// ─── HELPERS ─────────────────────────────────────────────────────────────────

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Verificación: solo cachear respuestas exitosas
  if (response && response.status >= 200 && response.status < 300) {
    const cache = await caches.open(cacheName);
    cache.put(request, response.clone());
  }
  return response;
}

async function cacheFirstWithExpiry(request, cacheName, days) {
  const cached = await caches.match(request);
  if (cached) {
    const fetchedAt = cached.headers.get("sw-fetched-at");
    if (fetchedAt) {
      const age = (Date.now() - Number(fetchedAt)) / (1000 * 60 * 60 * 24);
      if (age < days) return cached;
    } else {
      return cached;
    }
  }
  try {
    const response = await fetch(request);
    // Verificación: solo cachear respuestas exitosas
    if (response && response.status >= 200 && response.status < 300) {
      const stamped = new Response(response.clone().body, {
        status: response.status,
        statusText: response.statusText,
        headers: new Headers({
          ...Object.fromEntries(response.headers.entries()),
          "sw-fetched-at": String(Date.now()),
        }),
      });
      const cache = await caches.open(cacheName);
      cache.put(request, stamped);
    }
    return response;
  } catch {
    return cached || new Response("", { status: 503 });
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    // Verificación: solo cachear respuestas exitosas
    if (response && response.status >= 200 && response.status < 300) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response("", { status: 503 });
  }
}

async function networkFirstWithOfflineFallback(request) {
  try {
    const response = await fetch(request);
    // Verificación: solo cachear respuestas exitosas
    if (response && response.status >= 200 && response.status < 300) {
      const cache = await caches.open(PAGES_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    // Fallback a la página offline pre-cacheada en install
    return caches.match(OFFLINE_URL);
  }
}
