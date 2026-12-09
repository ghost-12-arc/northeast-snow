const CACHE_NAME = "ne-snow-v13";
const ASSETS = ["./", "./index.html", "./styles.css", "./app.js", "./forecast-math.js", "./manifest.json"];

self.addEventListener("install", (event) => {
  // Fetch assets past the HTTP cache so a new version never precaches stale files.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          ASSETS.map((url) =>
            fetch(url, { cache: "reload" }).then((res) => {
              if (!res.ok) throw new Error("precache failed: " + url);
              return cache.put(url, res);
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const activated = (async () => {
    const keys = await caches.keys();
    const hadOldCache = keys.some((key) => key !== CACHE_NAME);
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
    return hadOldCache;
  })();
  event.waitUntil(activated.then(() => undefined));

  // Pages loaded under an older worker may be showing an old build. Reload them once so the
  // new version appears without a manual refresh (skipped on a first install). This must not
  // run inside waitUntil: the reload request needs this worker to finish activating first.
  activated.then(async (hadOldCache) => {
    if (!hadOldCache) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    windows.forEach((client) => client.navigate(client.url).catch(() => {}));
  });
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isOpenMeteo = url.hostname.endsWith("open-meteo.com");
  if (!isSameOrigin && !isOpenMeteo) return;
  // Network first so a deploy is picked up immediately; cache is the offline fallback.
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          return isSameOrigin ? caches.match("./index.html") : Response.error();
        }),
      ),
  );
});
