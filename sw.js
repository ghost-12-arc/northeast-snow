const CACHE = "ne-snow-v28";
const ASSETS = [
  "./index.html", "./styles.css", "./app.js", "./forecast.js", "./forecast-math.js",
  "./resorts.js", "./manifest.json", "./storm-ridge.jpg", "./alpine-512.png", "./alpine-192.png",
];
const shell = new URL("./index.html", self.location.href).href;
const staticAssets = new Set(ASSETS.map((asset) => new URL(asset, self.location.href).href));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(ASSETS.map((asset) => new Request(new URL(asset, self.location.href), { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const activation = (async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith("ne-snow-v") && name !== CACHE);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
    return old.length > 0;
  })();
  event.waitUntil(activation);
  // Navigations can complete only after this worker becomes active.
  activation.then(async (updated) => {
    if (!updated) return;
    const windows = await self.clients.matchAll({ type: "window" });
    for (const client of windows) client.navigate(client.url).catch(() => {});
  });
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match(shell)) ?? Response.error()));
  } else if (staticAssets.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) ?? fetch(request)));
  }
});
