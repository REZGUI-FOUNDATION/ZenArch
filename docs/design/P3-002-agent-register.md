# P3-002: agent register, heartbeat and queue

Task [P3-002](../../tasks/phase-3.md), milestone M3-B. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
To hand out work (P3-003), ZenArch must know which agents exist, whether each one is alive, and what already waits for each. Today the situation report has two separate lists: interactive sessions (from Claude Code hooks, `status.ts`) and the agents of an agent company (`agents.ts`, read from the company's API with its own `lastHeartbeatAt`). Neither says "this agent may take work" or "this is its queue".

## Options
| Option | Verdict |
|---|---|
| A. Agents register themselves through an MCP tool | Refused alone: an agent would decide that it takes work. ZenArch never grants itself or an agent a permission. |
| B. Every seen agent appears in the register automatically; taking delegated work needs a mark from the human | **Recommended** |
| C. The human types every agent by hand | Rebuilds what the adapters already see (rule 7). |

## Recommendation
1. **Register** = a pure merge of what the adapters already report: each interactive session and each agent-company agent becomes one row `{ id, kind: "session" | "company-agent", tool, project?, name, lastSignal?, mayLead }`. Nothing is stored for this part; it is rebuilt from signals each time.
2. **Heartbeat** = time since the last signal, never the screen (rule 13): the last hook event of a session (journal), or the company's `lastHeartbeatAt`. Four states (three before P6-152): `live` (a signal in the last 2 minutes), `quiet` (2 to 15 minutes), `unknown` (over 15 minutes with no end signal, or no signal time; P6-152), `gone` (an end signal: the session ended). These are display thresholds in one constant; they do not change what an agent may do.
3. **May lead** = a mark the human sets per agent, kept in the control document `leads.json` (P3-007). Only a human-source write sets or clears it; any other source is refused and audited. Which agents may take work before any mark is board question Q4.
4. **Queue** = derived, not stored: the `ready` tasks whose assignee is that agent, oldest first (from the task fold of P3-013). Handing the next task to a `live` agent is the dispatcher of P3-003, limited by the lead cap of P3-009.

## Entity changes
- Control document `leads.json`: `{ v: 1, leads: [{ id, kind, since }] }`.
- Audit actions `lead.mark`, `lead.unmark`, `lead.refused`.

## Security under the policy engine and rule 14
- The register reads only what the adapters already publish on the bus; it never calls an adapter (rule 14).
- A mark is a permission: it is written only from the human source, through a write route with the checks of `src/server/write.ts`.

## Tests
- **Milestone M3-B (fake clock):** an agent appears with its first signal, goes `quiet` then `gone` with no signal, and comes back `live` with a new one.
- Merge: a session and a company agent with the same name stay two rows; a row has no field the adapters did not give.
- Marks: a human write sets it; an agent-source write is refused, audited, and changes nothing.
- Queue: only `ready` tasks of that agent, oldest first.

## Board questions
- **Q4**: which agents may take delegated work before the human marks any.

## Split
Rows P3-023 to P3-029 in [tasks/phase-3.md](../../tasks/phase-3.md).
