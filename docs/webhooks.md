# Webhooks and the inbox

Many tools can only say "something happened" by calling a URL. ZenArch takes those calls into the inbox, and the inbox is the one list of everything that arrived. Designs: [P6-040 webhooks](design/P6-040-webhooks.md) and [P6-041 inbox](design/P6-041-inbox.md) (milestone M6-C).

## Incoming webhooks
A webhook is a connection of the kind `webhook`, with its own token. Nothing exists until you add one.
- **Add one** with `POST /api/connections` and `{ name, kind: "webhook" }` from the cockpit (the connections routes, human only). The token is shown once; only its hash is kept. Revoke it like any connection. A button for it on the Agents tab may not exist yet [TO VERIFY].
- **Call it:** `POST /connect/hook` with the token in the `x-zenarch-connection` header or as `Authorization: Bearer <token>`. Only a webhook token works here, and it works nowhere else.
- **Limits:** `application/json` or `text/plain`, at most 64 KiB, 30 calls a minute per hook (429 beyond). A request that carries an `Origin` header or comes cross-site is refused (403): webhooks come from programs, not web pages.
- **Reach:** the `127.0.0.1` listener only. The phone listener does not serve it, and there is no public address.
- **What is kept:** one journal record `webhook.received` per call: the hook, its name, the size, a label and the body. The body goes through the secret scanner first (each hit becomes `[redacted]`, and the record is S3 when anything was found, else S2) and is cut at 16 KiB.
- **It never acts.** A call adds one record and reads nothing back. It cannot start anything, and an autonomy rule cannot turn it into an action.

## Outgoing webhooks
You add destinations one by one (`control/hook-targets.json`, at most 20). The address must be `https://`, or `http://` on loopback. A send is the action `webhook.send`: level L2, so it asks until an autonomy rule allows it; the text passes the send gate for `hook:<id>` (ceiling S1). It is sent with a 10-second timeout, redirects are not followed, the answer body is not kept, and the audit line `webhook.sent` holds the status and size, never the body. Outgoing sends data off this PC, so it is your choice per destination.

## The inbox
The inbox folds what is already stored; it keeps no second copy.

| Item | Comes from | Leaves "to do" when |
|---|---|---|
| decision | a pending permission request | answered or expired |
| step | an open human step of a task | done or declined |
| message | a paired chat's message that is not a decision reply | you mark it read |
| webhook | a `webhook.received` record | you mark it read |
| capture | a capture not yet sorted ([capture.md](capture.md)) | sorted into a project |

- **Order:** to do first (decisions and steps, oldest first), then unread, newest first, then read ones for 30 days. At most 500 items are returned, with the count of the rest.
- **Read state:** only you mark an item read or unread (a phone counts as you); a decision or step cannot be marked away, it leaves by its own answer.
- **Titles only.** A title is short, never holds a body, and goes through the send gate for the browser (a title with a secret is masked).
- **Routes:** `GET /api/inbox` (with `?channel=<id>` to keep one channel; channels are `decisions`, `steps`, `channel:<name>`, `hook:<id>` and `capture:<from>`) and `POST /api/inbox/read` with `{ id, read }`.
- **Screen:** the Needs you tab shows the inbox under its list, with a filter by channel.
- **Not built yet:** nothing writes the journal record for a paired chat's message, so chat messages do not appear until the channel plugin does (P6-023).

The test that each channel gives one item, once, is `test/inbox-channels.test.ts`.
