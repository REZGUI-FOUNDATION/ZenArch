# P6-040: webhooks

Task [P6-040](../../tasks/phase-6.md), milestone M6-C. Status: design, written 15/12/2026 by the phase 6 cloud run. Board question Q4 (who may reach an incoming webhook) answered A by the board's standing answer of 15/12/2026. Q5 (outgoing webhooks) answered A by the board on 15/12/2026.

## Problem
Many tools can only say "something happened" by calling a URL. ZenArch should take those calls into the inbox. Some tools can only receive a URL call, so sending one is asked for too; that sends data off the PC (rule 5).

## Incoming
### Options
| Option | Verdict |
|---|---|
| A. Reuse the bridged tools' door (P5-013): a webhook is a connection of the new kind `webhook`, with its own token; a new route takes any JSON body | **Recommended**: one token store, one door, no new listener (rule 7) |
| B. A separate hook store and route | Refused: a second copy of `connections.ts` |
| C. Token in the URL path | Refused: URLs end up in logs and histories |

### Recommendation
1. **Add a hook.** Settings, Connections, "Add a webhook": `addConnection(home, human, { name, kind: "webhook" })`. The token is shown once; only its sha256 is kept. Revoke as any connection. Nothing exists until the human adds one.
2. **Route** `POST /connect/hook`: the token in `x-zenarch-connection` or `Authorization: Bearer <token>` [TO VERIFY] which senders can set a header at all. Only a `webhook` connection's token works here, and it works nowhere else.
3. **Reach (Q4, A).** The `127.0.0.1` listener, and the phone listener (P6-001) when it is on. No public address.
4. **Limits.** `application/json` or `text/plain`, at most 64 KiB; 30 calls a minute per hook (429 beyond); a request with an `Origin` header or a cross-site `Sec-Fetch-Site` is refused (403): webhooks come from programs, not web pages.
5. **What is kept.** One journal record `webhook.received` `{ hook, name, size, label, body }`, source `hook:<id>`. The body is passed through the secret scanner first: each hit is replaced by `[redacted]` and the record is labelled S3 if anything was found, else S2. The body is cut at 16 KiB after redaction.
6. **It never acts.** The record is an event (ENTITY-MODEL, section 3). It shows in the inbox (P6-041). An autonomy rule can never turn a webhook into an action by itself; a later automation row would be its own design.

## Outgoing (P6-043, board Q5: A)
- Destinations added one by one by the human: `{ id, name, url }` in control document `hook-targets.json`. The URL must be `https://`, or `http://` on loopback.
- A send is the action `webhook.send`, kind `send-message` (L2: asks until an autonomy rule allows it), through `requestAction` (P3-040) and the send gate with the destination `hook:<id>`, ceiling S1.
- Sent with `fetch`, 10-second timeout, no redirects followed, the response body not kept. Audited `webhook.sent` with the status code and size, never the body.

## Entity changes
- Connection kind `webhook`; journal type `webhook.received`; source form `hook:<id>`.
- `hook-targets.json`, action `webhook.send`, destination `hook:<id>`, audit `webhook.sent`.

## Security under the policy engine and rule 14
- An incoming call can only add one journal record. It reads nothing and triggers nothing.
- Secrets in a body are redacted before they are written.

## Tests
- A `webhook` token posts a JSON body: one `webhook.received` record with the hook source.
- A `bridge` connection's token on `/connect/hook` gets 401; a webhook token on `/connect/events` gets 401.
- Over 64 KiB gets 413; the 31st call in a minute gets 429; a request with `Origin` gets 403.
- A body with a fake key is stored redacted and labelled S3.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-048 | Core: connection kind `webhook`, and the pure redact-and-label of a body | 120 |
| P6-042 | Server: `POST /connect/hook`, limits, the journal record | 170 |
| P6-043 | Outgoing (board Q5: A) | 200 |
