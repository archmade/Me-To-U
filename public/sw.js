// Me To U service worker
//
// Privacy boundary: this worker only caches the public app shell (manifest and
// icons) plus Vite's public hashed build assets under /assets/. It never caches
// HTML navigations, API responses, auth data, messages, photos, gifts, letters,
// or push subscription data. Navigations and all Supabase traffic stay online.

const CACHE_PREFIX = "m2u-static-";
const CACHE_NAME = "m2u-static-v1";
const CORE_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function offlineResponse() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fff8fb"><title>Offline — Me To U</title><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#fff8fb;color:#4e3f5a;font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}main{max-width:22rem;padding:32px 28px;border:1px solid #fff;border-radius:28px;background:rgba(255,255,255,.7);box-shadow:0 30px 60px -40px rgba(61,32,71,.55)}h1{margin:0 0 8px;font:400 28px/1.15 Georgia,serif;color:#2b2033}p{margin:0;color:#7e6b8c}a{display:inline-block;margin-top:18px;padding:10px 18px;border-radius:999px;background:linear-gradient(115deg,#c14e7d,#7d63cf);color:#fff;text-decoration:none;font-weight:500}</style></head><body><main><h1>Just a little offline.</h1><p>Me To U needs a connection to open your private space. Nothing was lost — try again once you are back online.</p><a href="/">Try again</a></main></body></html>',
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}

async function cachePublicAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.ok && response.type === "basic") {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;

  // Navigation requests always go to the network. Only a generic offline
  // page is returned if the network is unavailable; no HTML is cached.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => offlineResponse()));
    return;
  }

  if (request.headers.has("authorization") || request.headers.has("range")) {
    return;
  }

  const isPublicAsset =
    url.pathname === "/manifest.webmanifest" ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/assets/");
  if (!isPublicAsset) return;

  // Bypass the HTTP cache for icons/manifest so refreshed versions are seen,
  // while hashed /assets/ files can be served cache-first.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cachePublicAsset(request));
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok && response.type === "basic") {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
  );
});

function safeInAppUrl(value) {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  if (value.startsWith("//")) return "/";
  try {
    const resolved = new URL(value, self.location.origin);
    if (resolved.origin !== self.location.origin) return "/";
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return "/";
  }
}

function notificationCopy(payload) {
  const data = payload && typeof payload === "object" ? payload : {};
  const title =
    typeof data.title === "string" && data.title.trim()
      ? data.title.trim().slice(0, 80)
      : "Me To U";
  const body =
    typeof data.body === "string" && data.body.trim()
      ? data.body.trim().slice(0, 180)
      : "Something new is waiting in your private space.";
  const kind = ["message", "photo", "gift", "letter"].includes(data.kind)
    ? data.kind
    : "update";
  const tag =
    typeof data.tag === "string" && data.tag.trim()
      ? data.tag.trim().slice(0, 120)
      : `m2u-${kind}`;
  return {
    title,
    body,
    kind,
    tag,
    url: safeInAppUrl(data.url),
  };
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const copy = notificationCopy(payload);
  event.waitUntil(
    self.registration.showNotification(copy.title, {
      body: copy.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: copy.tag,
      renotify: false,
      data: { url: copy.url, kind: copy.kind },
      vibrate: copy.kind === "message" || copy.kind === "photo" ? [80, 60, 80] : [80],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeInAppUrl(event.notification.data?.url || "/");

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (!("focus" in client)) continue;
        // Ask the running single-page app to route in place, then focus it.
        try {
          client.postMessage({ type: "M2U_NAVIGATE", url: target });
        } catch {
          // Focusing still helps even if a message cannot be posted.
        }
        try {
          await client.focus();
          return;
        } catch {
          // Try the next window client.
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(target);
      }
    })()
  );
});
