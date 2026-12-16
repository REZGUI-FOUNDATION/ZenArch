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

// Push (task P6-007, board Q2 A): the push itself is empty. The words are fixed here, and the count comes from the
// cockpit through this phone's own cookie, so the push service of the browser maker never sees a content.
// Facts (https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/push_event, read 16/12/2026 [TO VERIFY]
// on a real phone, P6-010): a push event must end in a visible notification.
const NOTE_TITLE = "ZenArch needs you";
const NOTE_TAG = "zenarch-needs-you";

/** How many things wait, from the situation report: sessions that wait plus held requests, without counting a session twice. */
function waitingCount(report) {
  const decisions = Array.isArray(report && report.decisions) ? report.decisions : [];
  const needs = Array.isArray(report && report.needsYou) ? report.needsYou : [];
  const held = new Set(decisions.map((d) => d.session));
  return decisions.length + needs.filter((n) => !(n.reason === "permission" && held.has(n.session))).length;
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let body = "";
    try {
      const res = await fetch("/api/sitrep", { credentials: "same-origin", cache: "no-store" });
      const n = res.ok ? waitingCount(await res.json()) : 0;
      if (n > 0) body = String(n);
    } catch {
      // no count: the fixed words still show
    }
    await self.registration.showNotification(NOTE_TITLE, { body, tag: NOTE_TAG, renotify: true, icon: "/icon.svg" });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = all.find((c) => "focus" in c);
    if (open === undefined) return self.clients.openWindow("/#needs");
    open.postMessage("zenarch-needs"); // the page goes to Needs you itself, without a reload (lib/push.ts)
    return open.focus();
  })());
});
