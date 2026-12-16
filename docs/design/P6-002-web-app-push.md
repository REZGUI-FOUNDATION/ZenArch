# P6-002: installable web app and push

Task [P6-002](../../tasks/phase-6.md), milestone M6-A. Status: design, written 15/12/2026 by the phase 6 cloud run. Board question Q2 (what a push may carry) answered A by the board on 15/12/2026: no content, only "ZenArch needs you" and a count, opt-in per phone.

## Problem
On the phone the cockpit should open like an app from the home screen, and tell the human when something waits. A web app manifest makes it installable; a service worker and the Push API make it reachable when the page is closed. A web push passes through a push service run by the browser maker, so it leaves the PC (rule 5).

## What browsers allow [TO VERIFY]
These points come from the W3C Secure Contexts specification and MDN. The cloud run could not reach either site, so each one is [TO VERIFY] before P6-006 is merged:
- An `http://` page is a secure context only on `localhost`, `127.0.0.0/8` and `::1`. An `http://` page on a private-network address (the second listener of P6-001) is not.
- Service workers and the Push API work only in a secure context.
- A manifest without a service worker may still give a home-screen shortcut on some phone browsers.

Sources to check: <https://www.w3.org/TR/secure-contexts/>, <https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts>, <https://developer.mozilla.org/en-US/docs/Web/API/Push_API>.

## Options for a secure context on the phone
| Option | Verdict |
|---|---|
| A. HTTPS on the second listener with a certificate and key the user already has (for example one their private network issues for the PC's name); `phone.json` keeps the two file paths, never the files | **Recommended**: ZenArch makes no certificate and sends nothing anywhere |
| B. ZenArch makes its own certificate authority and asks the user to install it on the phone | Refused: a root certificate on the phone is a large, lasting power |
| C. No service worker and no push on the phone; the manifest only | The fallback when the user has no certificate |

## Recommendation
1. **Manifest** `ui/public/manifest.webmanifest`: name, short name, start URL `/`, `display: standalone`, theme and background colors from the design tokens, the existing icons. No data. Linked from `index.html`. Served with the type `application/manifest+json`.
2. **Service worker** `ui/public/sw.js`, registered only in a secure context (`window.isSecureContext`), so the `127.0.0.1` cockpit and an HTTPS phone listener get it, and plain HTTP does not try. It caches the UI shell only: `index.html`, the hashed JS and CSS files, the manifest and the icons. It never caches a response from `/api/`, `/pair` or `/connect/`; those always go to the network. A new build replaces the cache by its version name.
3. **CSP.** `worker-src 'self'` and `manifest-src 'self'` join the policy in `guard.ts`; nothing else changes.
4. **HTTPS listener (option A).** `phone.json` gains optional `cert` and `key` paths. With both set and readable, the second listener uses `node:https`; the cookie gains `Secure`. Without them it stays HTTP and the Settings card says that push and offline open are not available.
5. **Push (P6-007, board Q2: A).** Built 16/12/2026. The push is an **empty message**: no payload, so no encryption is needed and the push service sees no content, not even the count. The service worker shows the fixed title "ZenArch needs you" and reads the count itself from `/api/sitrep` with the phone's own cookie. Sending is the Web Push protocol (RFC 8030) with a VAPID header (RFC 8292) made with `node:crypto` only: **no dependency**. The VAPID key is made on this PC and kept in `<home>/push/vapid.json` with owner-only rights; only its public half is given to a phone (`GET /api/push/key`, phone listener only). A paired phone opts in with `POST /api/push { endpoint }` (or `{ off: true }`); the endpoint is kept in `phones.json` next to its phone, never shown to a browser, and dies with the phone (revoke) or when the push service answers 404 or 410. The endpoint is called by this PC, so it must be an https address of a real name on the standard port (no address, no local name, no credentials). Each send passes the send gate with the destination `push` (ceiling S0, what it carries is labelled S0) and is audited as `push.sent` with counts only. A push goes out when the count of alerts grows, never twice within a minute; the count is recomputed only when the journal or the control state changed, or once a minute, and not at all while no phone opted in.

   **Which push goes out (P6-008).** The count is not every alert: `src/core/push-attention.ts` keeps the alerts whose attention level notifies (`DELIVERY[level].notify`: critical, decision and important; info and background never) and that the quiet hours let through now (`routeAt`, the same `route()` as the cockpit: only critical passes, or down to the level the human chose; a security alert always passes). An alert held back by the quiet hours is not counted, so the count grows when the hours end and the digest goes out as one push, within a minute (the watch recounts once a minute). The `Urgency` header of the push follows the highest level in the count (critical: high, decision: normal, important: low).

   **Still to check on a real phone and a real push service (P6-010) [TO VERIFY]:** that the three push services accept `Authorization: vapid t=...,k=...` and an empty body with `TTL`; that a browser shows a notification for a push with no data (a push event must end in a visible notification: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/push_event); that iOS and Safari web push work with no payload; that the secure-context facts above hold for the HTTPS phone listener; the permission and subscribe steps of the card (`PushSetting.tsx`). If a service needs a payload, RFC 8291 (message encryption) is the next step and still needs only `node:crypto`.

## Entity changes
- `phone.json`: optional `cert`, `key`.
- `phones.json` gains a push subscription per phone; destination `push` (ceiling S0); audit action `push.sent`.

## Security under the policy engine and rule 14
- The shell cache holds no data, so a lost phone shows an empty shell without its cookie.
- Push is off until the human turns it on for one phone, and it carries no content (Q2).

## Tests
- Manifest: valid JSON, start URL `/`, served with its type.
- Service worker: a script test that the fetch handler answers `/api/` from the network only, and the shell from the cache.
- CSP: the two new directives are present and nothing else changed.
- Listener: with a test certificate pair it answers over HTTPS and the cookie is `Secure`.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-006 | UI: manifest and the shell-only service worker, CSP | 150 |
| P6-015 | Server: HTTPS on the second listener with the user's certificate and key | 120 |
| P6-007 | Push with no content (board Q2: A) | 200 |
