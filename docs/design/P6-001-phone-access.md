# P6-001: phone access

Task [P6-001](../../tasks/phase-6.md), milestone M6-A. Status: design, written 15/12/2026 by the phase 6 cloud run. Board question Q1 answered A by the board's standing answer of 15/12/2026.

## Problem
The cockpit listens on `127.0.0.1` only (rule 6). A phone cannot reach it. A wider binding must require authentication and be off by default. ROADMAP.md names two ways: the agent tool's native remote control, or a private network the user chooses.

## Options
| Option | Verdict |
|---|---|
| A. A second listener on one address of a private network the user already runs, off by default; a phone must be paired from the PC screen | **Recommended (Q1, A)** |
| B. Only the agent tool's native remote control | Stays possible outside ZenArch; decisions of other tools would stay on the PC |
| C. A public tunnel | Refused: the cockpit becomes reachable from the internet |

## Recommendation
1. **Settings.** Control document `phone.json` `{ v: 1, on: false, address, port }`. Off by default. Only the human source changes it, from the `127.0.0.1` listener; every change is audited (`phone.settings`).
2. **Which address.** One IPv4 or IPv6 address that is assigned to a network interface of this PC now (`os.networkInterfaces()`), and that is private: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10` (shared address space, used by some mesh networks) or `fc00::/7`. Refused: loopback, `0.0.0.0`, `::`, link-local, any public address. The check is a pure function with the interface list passed in.
3. **Second listener.** When `on` is true and the address is present, `serve.ts` starts a second `node:http` server on `address:port` (default port 3701). If the address is gone, it does not start and the sitrep says why. The `127.0.0.1` listener is unchanged and keeps its start token.
4. **Pairing.** On the PC, the human presses "Pair a phone" in Settings. ZenArch shows an 8-digit code, valid 5 minutes, used once, and kept only in memory as a hash. The phone opens `http://<address>:<port>/pair`, types the code and a name. Five wrong codes end the code. A good code gives the phone a random 32-byte token in an `HttpOnly; SameSite=Strict` cookie (`zenarch_phone`, 30 days). Only the token's sha256 is stored, in control document `phones.json`, as `connections.ts` does.
5. **What a phone may do.** Read routes, and an allow-list of writes: answer a decision, answer a human step, and later rows' inbox read state and capture. Never: start a chat or a launch, change autonomy, the assistant, the update, connections, phone settings or pairing. Each phone answer is the human source with `id: "phone:<phone id>"`, so the audit log shows which phone.
6. **Guard.** The second listener has its own guard: the Host must be exactly `<address>:<port>`, a present Origin must be `http://<address>:<port>`, the start token and its cookie are not accepted there, and every request but `/pair` needs a live phone cookie. A revoked phone gets 401 at once.
7. **Limits.** 60 requests a minute per phone; 10 pairing tries a minute per remote address; at most 10 paired phones.
8. **Transport.** The listener speaks plain HTTP. The private network is what encrypts the path; the docs say so. Whether a browser treats such an address as a secure context is P6-002's question.

## Entity changes
- Control documents `phone.json` and `phones.json`.
- Audit actions `phone.settings`, `phone.pair`, `phone.pair-failed`, `phone.revoke`, `phone.refused`.
- Source id form `phone:<id>`.

## Security under the policy engine and rule 14
- A phone is the human, from another screen. It gains no right the PC screen lacks, and loses the risky ones (item 5).
- An answer from a phone passes the same write checks, policy and audit as one from the PC.
- Rule 6 holds: off by default, and authentication (the pairing cookie) on every request.

## Added by P6-018 (16/12/2026)
- The phone's read routes include the live stream. Before each message the server checks that the phone is still paired, so a revoked phone's open stream ends instead of sending (at the latest with the next ping, 25 seconds).
- The allow-list of item 5 gains `POST /api/halt`: the stop only makes things safer. `/api/resume` stays off the list.
- The limit of item 7 counts `/api/` requests only, not the page's own files: opening the page twice in a minute used most of it, and the stream was then refused. A refused stream is opened again after 10 seconds.

## Added by P6-109 (16/12/2026)
- One phone holds at most 3 live streams. A new one ends the oldest: a phone that lost its network leaves dead streams behind, and refusing the new one would lock its live page out. The ended page gets a `replaced` event and waits until it is looked at again.
- The page does not ask again for a path that answered 404 on the phone's door, and on a phone it reads the parts beside the report at most every 30 seconds.

## Limits, stated to the user
- Anyone on the private network who steals the phone cookie can answer as that phone until it is revoked.
- [TO VERIFY] which mesh networks use `100.64.0.0/10`.

## Tests
- Address check: private addresses on an interface pass; public, loopback, wildcard and absent ones are refused.
- Listener: off by default; a wrong Host gets 421; a request without a phone cookie gets 401; the start token is refused.
- Pairing: a good code pairs once; a reused, late or sixth wrong code fails and is audited.
- Allow-list: a phone may answer a decision; `/api/chat/launch` and `/api/autonomy` get 403.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-012 | Core: `phone.json` settings and the pure address check | 150 |
| P6-003 | Server: the second listener and its guard | 190 |
| P6-004 | Core: paired phones, codes, list, revoke | 180 |
| P6-013 | Server: `/pair` page and route, the phone allow-list | 180 |
| P6-014 | UI: Settings, Phone: on, address, pair code, list, revoke | 190 |
