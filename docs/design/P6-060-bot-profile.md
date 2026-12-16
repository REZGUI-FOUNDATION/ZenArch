# P6-060: bot profile format v1

Task [P6-060](../../tasks/phase-6.md), milestone M6-D. Status: design, written 15/12/2026 by the phase 6 cloud run.

## Problem
Bots arrive from many places: a chat channel plugin, an agent company, a script that posts webhooks. The human needs one list of them, with the same few facts for each, and the policy engine needs to know how far each one may go.

## Options
| Option | Verdict |
|---|---|
| A. One small versioned profile per bot, kept in the control state, written by the human | **Recommended** |
| B. Each plugin describes its bots its own way | Refused: no one list, no shared limits |
| C. Profiles in the plugin manifest | A plugin may run many bots, and the human sets the limits, not the plugin |

## Format v1
```json
{
  "profile": 1,
  "id": "release-notes",
  "name": "Release notes bot",
  "channel": "channel:telegram",
  "owner": "human",
  "capabilities": ["read", "send-message"],
  "autonomy": "ask",
  "ceiling": "L2"
}
```
| Field | Rule |
|---|---|
| `profile` | The format version. A reader accepts the versions it knows and refuses a higher one, as the plugin contract does (`src/core/manifest.ts`). |
| `id` | `^[a-z][a-z0-9-]{0,39}$`, unique. Register id `bot:<id>`. |
| `name` | 1 to 80 characters. |
| `channel` | A destination id (`channel:<plugin>`, `hook:<id>`) or `none`. |
| `owner` | `human`, or a register id of the agent that runs it. |
| `capabilities` | Action kinds from `ACTION_KINDS` (`src/core/autonomy.ts`), at most 11. |
| `autonomy` | `ask` (every action asks) or `rules` (the autonomy rules with `agent: "bot:<id>"` decide). |
| `ceiling` | `L0`, `L1` or `L2`. A bot's action above its ceiling is refused, not asked. L3 and L4 are never a bot's ceiling. |

## Where it lives
Control document `bots.json` `{ v: 1, bots: [profile, ...] }`, at most 200 bots. Add, change and remove from the human source only; each audited (`bot.add`, `bot.change`, `bot.remove`, `bot.refused`). A bad profile is refused whole, with the first problem in plain words.

## In the agent register
`buildRegister` gains a third input: the profiles. Each becomes a row `{ id: "bot:<id>", kind: "bot", tool: <channel>, name }`, with its last signal from the journal records of its channel. A bot can get a "may lead" mark only after P6-062 widens the register id pattern in `leads.ts`.

## Security under the policy engine and rule 14
- The ceiling is checked before the policy engine: it can only refuse, never allow.
- A capability not in the list is refused, whatever the autonomy rules say.
- An unknown or removed bot id is refused, and so is a bot that says it is the human.
- Built in P6-089: `src/core/bot-limits.ts`, called by `requestAction` for every action. Each refusal is in the audit log as `action.deny` with a `bot:` rule.

## Tests
- A good profile passes; a missing field, an unknown capability, `ceiling: "L3"` and `profile: 2` are refused with a reason.
- An agent-source add is refused and audited.
- The register lists a bot row next to sessions and company agents.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-069 | Core: the pure profile check (format v1) | 110 |
| P6-062 | Core: `bots.json`, human source only, audited; bots join the register | 180 |
| P6-072 | Server: the bots routes (`/api/bots`, `/change`, `/remove`) | 90 |
| P6-063 | UI: the bots registry in the Agents tab | 190 |
| P6-073 | UI: add or change a bot profile from the Agents tab | 190 |
