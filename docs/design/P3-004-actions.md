# P3-004: CLI and MCP actions through the policy engine

Task [P3-004](../../tasks/phase-3.md), milestone M3-D. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
Phase 3 adds things agents and the human can **do** through ZenArch: create or move a task, hand it to a lead, report on it, ask the human, take a lock. Today the MCP server is read only (plus the channel reply), and the CLI only reads or records auto runs. Each new action must pass the policy engine (ENTITY-MODEL, section 3: there is no other way down) and the audit log (rule 14), whoever asks.

## Options
| Option | Verdict |
|---|---|
| A. Each MCP tool and CLI command checks its own rules and writes directly | Refused: one forgotten check is a hole; rule 14 wants one path. |
| B. One action envelope and one core function `requestAction` that every caller uses | **Recommended** |
| C. Actions as HTTP calls to the local server from the CLI and MCP | Extra moving parts; the MCP server and the CLI already run in-process with the core. |

## Recommendation
1. **Envelope**: `{ kind, target, params, source }`. `kind` is from a closed list in the core: `task.create`, `task.edit`, `task.move`, `task.handoff`, `task.report`, `task.ask`, `lock.take`, `lock.release`. Each kind has a pure parameter check (sizes, ids, statuses).
2. **`requestAction(envelope)`**: checks the parameters, emits `action.request` on the event bus, asks the policy engine (P2-032: allow, deny or ask, with the autonomy rules of P4-005), and only on allow runs the core handler. An ask becomes a decision card in the decision room. Every outcome, refused ones too, is one audit entry with the rule that decided.
3. **Callers are thin.** An MCP write tool builds the envelope with `source: { kind: "agent", id: <session> }`; a CLI command builds it with the source of board question Q6; a browser write route builds it with `source: { kind: "human" }` after the token, Origin and confirmation checks.
4. **MCP write tools are listed only in channel mode**, where the server knows its own session; outside channel mode the MCP server stays read only.
5. Until the policy engine exists, no handler runs: the rows that call `requestAction` wait for P2-032.

## Entity changes
- Event `action.request` on the bus (bail mode, as the policy engine already plans).
- Audit actions `action.allow`, `action.deny`, `action.ask` with kind, target, source and rule.

## Security under the policy engine and rule 14
- One path down, for every source. A refused action writes nothing but its audit line.
- The CLI can be run by an agent from its own shell, so a CLI write cannot prove that a human typed it (Q6).
- Parameters are checked before the policy engine sees them, and again by the handler.

## Tests
- Parameter checks: every kind refuses unknown fields, oversize text and unknown ids.
- **Milestone M3-D:** an action the policy denies is refused, writes nothing but the audit line, and the MCP tool returns the reason.
- Channel mode: write tools are absent without a session, present with one.

## Board questions
- **Q6**: what source a CLI write carries.

## Split
Rows P3-039 to P3-044 in [tasks/phase-3.md](../../tasks/phase-3.md).
