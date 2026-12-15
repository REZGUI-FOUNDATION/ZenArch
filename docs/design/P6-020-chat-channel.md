# P6-020: the first chat channel

Task [P6-020](../../tasks/phase-6.md), milestone M6-B. Status: design, written 15/12/2026 by the phase 6 cloud run. Board question Q3 answered A by the board on 15/12/2026: AGENTS.md rule 4 is amended for the bot token of an official chat channel plugin.

## Problem
The human should be able to answer a decision from a chat app. Telegram is the roadmap's first example. A Telegram bot needs a token, and its messages pass Telegram's servers. Rule 4 allows that token only under the board amendment of 15/12/2026 (Q3), and rule 5 forbids sending data out silently.

## Options
| Option | Verdict |
|---|---|
| A. A channel contract in the core and a fake channel for tests first, then the Telegram plugin under the amendment | **Recommended**: the contract is tested before any token exists |
| B. Build the Telegram plugin first | Refused: the contract and the send gate come first |
| C. Each channel plugin talks to the decision files itself | Refused: breaks rule 14 |

## The channel contract (P6-022)
An `adapter-bot` plugin that declares the capability `channel` gets two things from the core, through the plugin host:
- **In:** `channel.message` events `{ channel, chat, from, text, at }`. `chat` and `from` are the service's own ids, kept as their sha256 in the audit log. `text` is at most 2000 characters, labelled S2 (P4-029). An event never acts (ENTITY-MODEL, section 3).
- **Out:** the action `channel.send` `{ channel, chat, text }`, of kind `send-message` (L2), through `requestAction` (P3-040), then the send gate with the destination `channel:<plugin>` (ceiling S1 by default), then the plugin's own `send`. The plugin never sends anything the core did not hand it.

## Pairing a chat
Like a phone (P6-001): the human presses "Pair a chat" in Settings, ZenArch shows a code, the human sends it to the bot. The first `channel.message` whose text is that code pairs its `chat`. Kept in control document `chats.json` `{ v: 1, items: [{ id, channel, chatHash, name, paired, revoked? }] }`. Human source only, audited. A message from a chat that is not paired is dropped, with one audit line (`channel.unpaired`) per chat per hour.

## What a message may carry
- **Notice:** when Needs you grows, one message to each paired chat: "ZenArch needs you: <count> waiting", and for each new decision a short reference (6 letters, unique while it waits) and its title. The title passes the send gate: above S1 it is replaced by "held back".
- Never a command text, a file path, a diff or a session id.

## How a reply becomes an answer (P6-024)
- `allow ABCDEF` or `deny ABCDEF <reason>` from a paired chat. Anything else gets the short help text.
- The core maps the reference to the decision id and calls the same `writeAnswer()` as `/api/decisions/answer`, with the source `{ kind: "human", id: "chat:<chat id>" }`. The audit line names the channel and the paired chat.
- A late, unknown or already answered reference gets a plain reply ("already answered", "expired").
- L3 decisions are not answered from a chat: the reply says "open the cockpit". A chat is one factor; L3 needs the card and its shown effect.

## Telegram (P6-023, board Q3: A)
- Long polling with the Bot API `getUpdates`, so nothing needs to reach the PC from outside. [TO VERIFY] in the Bot API documentation (<https://core.telegram.org/bots/api>) before the plugin is written.
- The token, entered by the user, opt-in, kept owner-only in the ZenArch home like the local gateway key, never logged, never sent to the browser; the plugin runs isolated (P4-015) with the network permission for `api.telegram.org` only.

## Entity changes
- Capability `channel`; event `channel.message`; action `channel.send` (kind `send-message`).
- Control document `chats.json`. Destination `channel:<plugin>`, ceiling S1.
- Audit actions `chat.pair`, `chat.revoke`, `channel.unpaired`, `channel.answer`.

## Security under the policy engine and rule 14
- A message in is an event; only the reply grammar, from a paired chat, reaches `writeAnswer()`, and it never answers L3.
- A message out is an action: policy, send gate, audit. A plugin never reads the decision files.

## Tests
- Fake channel plugin in `test/fixtures/`: a paired chat's `allow ABCDEF` answers the decision; an unpaired chat's is dropped and audited; L3 is refused.
- Send gate: an S2 title is held in a notice.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-022 | Core: the contract (event in, `channel.send` out through `requestAction`) | 180 |
| P6-028 | Core: paired chats in `chats.json`, pair by code, revoke, human source only, audited | 170 |
| P6-029 | Core: the notice text and the 6-letter references (pure) | 120 |
| P6-024 | The reply grammar to `writeAnswer()` | 160 |
| P6-023 | Telegram plugin under the amendment of rule 4 | 200 |
