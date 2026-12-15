# P6-021: the bots lead

Task [P6-021](../../tasks/phase-6.md), milestone M6-B. Status: design, written 15/12/2026 by the phase 6 cloud run.

## Problem
Once a chat channel exists, messages arrive that are not answers to a decision: a question, an order, a link. Someone has to read them and reply. ZenArch itself never leads (glossary, ENTITY-MODEL section 10), and ships no model. So an agent must do it, and only one the human picked.

## What the bots lead is
One agent of the agent register (an interactive agent session or an agent-company agent) that the human marks to lead the bots. At most one at a time. It must already carry a "may lead" mark (P3-025); clearing that mark also ends its bots lead role.

## Options
| Option | Verdict |
|---|---|
| A. One marked agent, fed by the core, acting only through `requestAction` | **Recommended** |
| B. ZenArch answers free text with plain rules | Not a lead; only the decision reply grammar (P6-020) stays rule-based |
| C. Each bot plugin picks its own agent | Refused: breaks rule 14 and the human's choice |

## What it gets
- Free-text `channel.message` events from paired chats (not the reply grammar), when the human turns on "forward to the bots lead". Off by default.
- They reach it the way a task reaches a live lead (P3-032): a channel message to its session, after the send gate with the destination `agent-session` (ceiling S2). The text stays labelled S2.

## What it may do, and at which level
| Action | Kind | Level | Default |
|---|---|---|---|
| Read the channel messages it was given | read | L0 | allow |
| Reply in a paired chat (`channel.send`) | send-message | L2 | ask; an autonomy rule for this agent may allow it |
| Make a task from a message (P3 task actions) | as P3-039 | L1 | as the autonomy rules say |
| Answer a decision, pair or revoke a chat or a phone, change marks or autonomy | - | L4 for it | never (D3, human source only) |
| Anything L3 | - | L3 | always the human's card |

Every action carries the source `{ kind: "agent", id: <register id> }`, so the audit log shows that the bots lead did it.

## Mark
Control document `bots-lead.json` `{ v: 1, lead?: <register id>, marked?: <time> }`. Set or cleared only from the human source; refused and audited for any other source (`bots-lead.refused`); every change audited (`bots-lead.set`, `bots-lead.clear`). Setting it for an agent without a "may lead" mark is refused.

## Security under the policy engine and rule 14
- The bots lead is a normal agent under the policy engine: the mark gives it messages, never a permission.
- The chat text it reads is untrusted input. A message that asks it to answer a decision cannot work: that path is human source only.

## Tests
- Mark: human sets; an agent source is refused and audited; an agent without a may-lead mark is refused; clearing the may-lead mark makes `botsLead()` return none.
- Forwarding: off by default; on, a free-text message reaches only the marked agent.
- A `channel.send` from the bots lead asks by default.

## Split
| Row | Part | Lines (estimate) |
|---|---|---|
| P6-025 | Core: the mark in `bots-lead.json` | 150 |
| P6-030 | Core: forward free text to the bots lead, off by default, through the hand-off path | 170 |
