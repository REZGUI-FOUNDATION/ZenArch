# P5-003: bridges and the `/connect` gateway

Task [P5-003](../../tasks/phase-5.md), milestone M5-C. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
Every tool needs its own adapter today. Many small tools (scripts, bots, home-made agents) could report their state themselves if ZenArch gave them one simple door. The door must keep the hard rules: status from signals the tool sends, never from its screen (rule 13); loopback only (rule 6); every message through the event bus, the policy engine and the audit log (rule 14).

## Options
1. **One adapter per tool.** Most precise, slowest to grow.
2. **A connection gateway** (`/connect`): a tool registers once, then sends events and heartbeats over loopback HTTP. Plus two thin bridges for tools that cannot speak HTTP: a **stdio bridge** (the tool writes documented JSON lines; `zenarch bridge -- <command>` forwards them) and a **REST bridge** (ZenArch polls a loopback status URL the tool serves).
3. **Read the tool's terminal output.** Refused: rule 13.

## Recommendation: option 2
- **Event format** (version 1): `{ "v": 1, "state": "working" | "idle" | "stuck" | "needs-you", "message"?: string (≤ 500 chars), "at"?: ISO time }`. Anything else is refused with a reason. Text passes the secret redaction before the journal.
- **Pairing.** A tool calls `POST /connect/pair` with a name and kind. The screen shows a six-digit code and the tool's name; the human confirms (board question Q7). The tool then gets its own connection token, stored by the tool, never the server token. Tokens are listed and can be revoked on the connection screen; every pairing and revocation is audited.
- **Events.** `POST /connect/events` with the connection token: one journal record `bridge.event` per message (source = the connection id). Rate limit: 10 per second per connection, body ≤ 4 KiB.
- **Heartbeats.** `POST /connect/heartbeat` every 30 s. After 3 missed beats the row shows "quiet since …" (never "working" forever, like P4-055).
- **Bridges.** The stdio bridge only forwards lines that parse as the event format; it never stores other output. The REST bridge polls `GET <loopback url>` every 30 s, GET only, redirects refused, same event format. A non-loopback URL is refused (board question Q8).
- **Connection screen.** A list: name, kind, state, last event, last heartbeat, revoke button.

## Entity changes
New entity "connection" (id, name, kind, created, revoked?) in the control state (`<home>/control/connections.json`, written only by the server for the human). New journal types `bridge.event`, `bridge.heartbeat`, `bridge.quiet`. Rows join the agent register (`src/core/register.ts`).

## Security under the policy engine and rule 14
- `/connect/*` paths need a connection token, not the server token, and are the only routes that accept one. No browser cookie works there; no connection token works anywhere else.
- A connected tool can only report. It cannot read the journal, call another plugin or start anything. Future commands to a tool go through the policy engine like any action.
- Loopback only; the server still binds 127.0.0.1.

## Tests
Pairing needs the human's confirm; a revoked token is refused; a bad event is refused with a reason; secrets in `message` are redacted; three missed heartbeats show "quiet"; the stdio bridge drops non-event lines; the REST bridge refuses a non-loopback URL and a redirect.

## Split
Rows P5-010 to P5-016 in [tasks/phase-5.md](../../tasks/phase-5.md). Pairing confirm: board question Q7. Remote REST hosts: Q8.
