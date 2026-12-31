/**
 * Keeps PHORA working without a connection. The page comes from the network
 * when there is one, so an update is never held back; its scripts and styles
 * have their content's hash in the name, so a cached copy is always right.
 * Customer data never passes through here: it stays in the browser's database.
 */
const CACHE = "phora";
const PAGE = new URL("./", self.location).href;
/** Servers may answer "Vary: Origin", and a script is requested with other headers than it was stored with. */
const ANY = { ignoreVary: true };

/** Stores the page with everything it needs, then drops the files of older versions. */
async function store(response) {
  const html = await response.clone().text();
  const wanted = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], PAGE).href).filter((url) => url.startsWith(self.location.origin));
  const cache = await caches.open(CACHE);
  await Promise.all(wanted.map(async (url) => (await cache.match(url, ANY)) || cache.add(url)));
  await cache.put(PAGE, response);
  const keep = new Set([PAGE, ...wanted]);
  for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
}

self.addEventListener("install", (event) => {
  event.waitUntil(fetch(PAGE, { cache: "no-cache" }).then(store).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) event.waitUntil(store(response.clone()).catch(() => {}));
          return response;
        })
        .catch(async () => (await caches.match(PAGE, ANY)) ?? Response.error()),
    );
  } else if (request.url.startsWith(self.location.origin)) {
    event.respondWith(caches.match(request, ANY).then((hit) => hit ?? fetch(request)));
  }
});
