# P4-004: sensitivity levels enforced before any send

Task [P4-004](../../tasks/phase-4.md), milestone M4-D. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
The manifest declares a sensitivity from S0 to S3 (`src/core/manifest.ts`), but no data item carries a level and nothing checks a level before data leaves the core. Today data leaves the core towards: the browser UI on `127.0.0.1`, the MCP tools over stdio, the chat channel to a Claude Code session, and the local model gateway (loopback only, docs/local-model.md). Later phases add bots and remote channels. Milestone M4-D is done when a sensitive item is held back in a test.

## Levels
| Level | Meaning | Examples |
|---|---|---|
| S0 | Public | the ZenArch version, a plugin name |
| S1 | Internal (default) | a session status, a project name |
| S2 | Personal or confidential | file contents, uploads, chat text, paths under the user's home |
| S3 | Protected | anything the secret scanner flags, keys, tokens, passwords |

## Options
| Option | Verdict |
|---|---|
| A. Each plugin filters its own output | Refused: one forgotten filter leaks; it breaks rule 14 (the core decides). |
| B. One pure gate in the core: every send names its destination; the gate compares the item's level with the destination's ceiling | **Recommended** |
| C. Encrypt S2 and S3 at rest and in transit | Later; does not answer "may this leave at all". |

## Recommendation
1. A label is `{ level, reason }`. The level of a composite item is the highest level of its parts. Unlabelled data counts as S1.
2. Labels come from rules, never from a model: a secret-scanner hit gives S3; the plugin manifest gives the level of what a plugin emits; uploads and file contents are S2.
3. Every destination has a ceiling. **S3 never goes to any model, local or not** (fixed, like the deny list). The browser on `127.0.0.1` may show S3 only masked. Default ceilings (board 15/12/2026, Q3): S2 may go to the local model gateway and the user's own Claude Code session; every other destination gets S1, so S2 is held there.
4. The gate is pure: `gate(item, destination) -> { send } | { hold, reason }`. A held item is replaced by a short placeholder ("held back: protected data") and one audit entry `send.held` with the destination, level and reason, never the content.
5. The first destination wired to the gate is the local model chat (`src/core/local-model-client.ts`), then the MCP tools, then the channel.

## Entity changes
- `Sensitivity` label on events and on outgoing payloads.
- Destination ceilings in the settings (control state).
- Audit action `send.held`.

## Security under the policy engine and rule 14
The gate is part of the core, next to the policy engine; a plugin cannot replace it (like the deny list). A plugin that sends must name a destination; the core sends, never the plugin.

## Tests
- Gate: S1 to the local model passes; S3 to any model is held; the highest part wins.
- Scanner label: a text with a fake key is S3.
- Local model chat: a message holding a fake key is replaced and audited; the key never reaches the fake gateway (milestone test).

## Split
Rows P4-028 to P4-032 in [tasks/phase-4.md](../../tasks/phase-4.md).
