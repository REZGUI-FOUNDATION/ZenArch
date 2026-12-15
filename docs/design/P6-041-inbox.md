# P6-041: one inbox

Task [P6-041](../../tasks/phase-6.md), milestone M6-C. Status: design, written 15/12/2026 by the phase 6 cloud run.

## Problem
After phase 6 things reach the human from many places: decisions, human steps, chat messages, webhooks, captures. Needs you (P2-041) lists what blocks work. The inbox is the one list of everything that arrived, so nothing is missed and nothing shows twice.

## Options
| Option | Verdict |
|---|---|
| A. A pure fold over what is already stored, plus a small read-state log | **Recommended**: no second copy of any item |
| B. Copy each item into an inbox store when it arrives | Refused: two truths that can drift |
| C. One tab per channel | Refused: the screen never grows a tab per source (ENTITY-MODEL, section 2) |

## Items
| Kind | Comes from | Id | Leaves the "to do" group when |
|---|---|---|---|
| `decision` | pending decisions (`decisions.ts`) | `decision:<id>` | answered or expired |
| `step` | open human steps (`steps.ts`, task fold) | `step:<task>/<step>` | done or declined |
| `message` | `channel.message` from a paired chat that was not a decision reply (P6-020) | `message:<journal id>` | read |
| `webhook` | `webhook.received` (P6-040) | `webhook:<journal id>` | read |
| `capture` | captures not yet sorted (P6-061) | `capture:<id>` | sorted into a project |

Each item: `{ id, kind, channel, title, at, label, todo, read }`. The title is short and never holds the body; the body opens on demand.

## Order
1. "To do": decisions and steps, oldest first (as Needs you).
2. Then unread messages, webhooks and captures, newest first.
3. Then read ones, newest first, for 30 days; older read items drop out of the list (they stay in the journal).
At most 500 items are returned; the count of the rest is given.

## Read state
Control record log `inbox.jsonl`, ops `inbox.read` and `inbox.unread` with the item id. Human source only (phone included). A decision or step cannot be marked read away: it leaves only by its own answer. The fold ignores ids it does not know.

## Contract
```ts
foldInbox(sources: InboxSources, read: ControlRecord[], now: Date) -> { items: InboxItem[], more: number }
```
Pure. `InboxSources` is the lists the server already reads (pending decisions, task fold, journal records of the two types, captures). The server route `GET /api/inbox?channel=<id>` filters by channel; `POST /api/inbox/read` writes one record.

## Security under the policy engine and rule 14
- Read only, apart from the read state. Marking read never answers anything.
- The browser gets titles masked by the send gate (destination `browser`): an S3 title is masked.

## Tests
- One item from each source gives five items, each once; a second fold gives the same list.
- An answered decision leaves "to do"; a read message moves below unread ones.
- A read record for a decision is ignored; an agent-source read is refused.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-044 | Core: the pure fold and the read-state log | 190 |
| P6-049 | Server: `GET /api/inbox` and `POST /api/inbox/read` | 140 |
| P6-045 | UI: the inbox view with a channel filter | 200 |
