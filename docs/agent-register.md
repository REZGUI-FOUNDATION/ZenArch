# The agent register

The register is one list of every agent ZenArch can see. It shows whether each agent is still giving signs of life, and how many tasks wait for it. Design: [design/P3-002-agent-register.md](design/P3-002-agent-register.md).

## Who is in it
- **Interactive agent sessions.** These come from the hook records of the journal. Their id is `session:<session id>`, and their tool is the journal source (`claude-code`).
- **Agents of an agent company.** These come from the latest snapshot of each orchestrator adapter. Their id is `agent:<company>/<agent>`, and their tool is the adapter's source (for example `paperclip`).

The register is built again on every read, from the situation report window of the journal and from the task log. Nothing about it is stored. Only the project folder's last name is shown, never a full path.

## Heartbeat
The heartbeat comes from the time of the agent's last signal only: a hook record for a session, the orchestrator's own heartbeat time for a company agent. ZenArch never reads it from the screen (rule 13).

| State | Meaning |
|---|---|
| `live` | A signal in the last 2 minutes |
| `quiet` | The last signal is 2 to 15 minutes old |
| `gone` | Older than 15 minutes, no signal at all, or the session ended |

The heartbeat is for display. It never changes a task or ends a delegation by itself.

## Queue
An agent's queue is its tasks that are `ready`, not archived, and assigned to it as the lead, oldest first. The queue is read from the task log each time; it is never stored on its own. See [tasks.md](tasks.md).

## Where to see it
- **Agents tab.** Each agent row shows the queue length, and the heartbeat word and shape before the time of the last heartbeat.
- **`GET /api/agents`** on the local server: `{ agents: [{ id, kind, tool, name, project?, container?, lastSignal?, ended, heartbeat, queue }] }`. Read only.
- **MCP read tool `zenarch_agents`:** the same view for an agent session (see [mcp.md](mcp.md)).

## Not built yet
- The "may lead" marks that let an agent take delegated work (row P3-025) wait for board question Q4.
- Handing a task to a lead (rows P3-032 to P3-035) waits for the policy engine (P2-032).

Code: `src/core/register.ts` (pure), `src/server/agents-route.ts`, `ui/src/components/Agents.tsx`.
