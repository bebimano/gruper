// Service Worker for Gruper Remote (Web Push, PWA & Offline Support)
const CACHE_NAME = "gruper-offline-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("gruper-offline-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Solo cachear peticiones del mismo origen y nunca cachear comprobaciones de versión ni APIs
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has("_vcheck") || url.searchParams.has("_ping") || url.pathname.startsWith("/api/")) return;

  // Assets estáticos con hash (/assets/, /_build/, /favicon.png, /manifest.json): Cache-first
  const isStaticAsset =
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/_build/") ||
    url.pathname === "/favicon.png" ||
    url.pathname === "/manifest.json" ||
    url.pathname.startsWith("/__l5e/");

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // Navegación HTML: Network-first con fallback a caché offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const rootFallback = await caches.match("/");
          if (rootFallback) return rootFallback;
          const maquinasFallback = await caches.match("/maquinas");
          if (maquinasFallback) return maquinasFallback;
          return new Response("Sin conexión", { status: 503, statusText: "Offline" });
        })
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || "Gruper Remote";
  const options = {
    body: data.body || "Tienes una nueva notificación en Gruper",
    icon: "/favicon.png",
    badge: "/favicon.png",
    data: {
      link: data.link || (data.data && data.data.link) || "/maquinas",
    },
    vibrate: [200, 100, 200],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data?.link || "/maquinas";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            client.navigate(link);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(link);
        }
      })
  );
});
