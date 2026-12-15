// ZenArch service worker (task P6-006, design docs/design/P6-002-web-app-push.md).
// It caches the UI shell only: the page, its scripts, styles, fonts and icons. It never caches data:
// /api/, /pair and /connect/ always go to the network and are never stored. Network first, so a new
// build shows at once; the cache only helps when the network is gone. A new version name drops old caches.
const SHELL_CACHE = "zenarch-shell-v1";
const NEVER = ["/api/", "/pair", "/connect/"];
const SHELL_TYPES = /^(text\/html|text\/css|text\/javascript|application\/javascript|application\/manifest\+json|image\/svg\+xml|image\/png|font\/woff2)/;

/** True when a request may be answered from or kept in the shell cache. */
function isShell(request) {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  return !NEVER.some((p) => url.pathname === p.replace(/\/$/, "") || url.pathname.startsWith(p));
}

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))));
});

self.addEventListener("fetch", (event) => {
  if (!isShell(event.request)) return;
  event.respondWith(
    fetch(event.request).then(
      (response) => {
        if (response.ok && SHELL_TYPES.test(response.headers.get("content-type") || "")) {
          const copy = response.clone();
          event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy)));
        }
        return response;
      },
      () => caches.match(event.request).then((hit) => hit || Response.error()),
    ),
  );
});
