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
| `unknown` | No end signal came, and the last signal is older than 15 minutes or has no time. Silence is not an end (P6-152) |
| `gone` | An end signal came: the session ended, or the company marked the agent ended |

The heartbeat is for display. It never changes a task or ends a delegation by itself.

## Queue
An agent's queue is its tasks that are `ready`, not archived, and assigned to it as the lead, oldest first. The queue is read from the task log each time; it is never stored on its own. See [tasks.md](tasks.md).

## Where to see it
- **Agents tab.** Each agent row shows the queue length, and the heartbeat word and shape before the time of the last heartbeat.
- **`GET /api/agents`** on the local server: `{ agents: [{ id, kind, tool, name, project?, container?, lastSignal?, ended, heartbeat, queue, mayLead }] }`. Read only.
- **MCP read tool `zenarch_agents`:** the same view for an agent session (see [mcp.md](mcp.md)).

## Who may lead
No agent may take delegated work until you mark it "may lead" (board, 15/12/2026). Only you set or clear a mark:
- **Sessions tab**, on the PC: **Make lead** in the row of a live session. It asks first and says what a lead may do, what it may not, and the lead cap. **Remove lead** takes the mark back with one click; a task the session already has goes on. A lead carries the word "Lead" there and in the Agents tab. The phone layout and a paired phone show none of this.
- `POST /api/agents/lead` with `{ id, may }`, where `id` is a register id. Each change is audited as `agent.lead.mark` or `agent.lead.unmark`.
- The marks live in `<home>/control/leads.json`. A missing or broken file means no agent may lead.
- Each register row says `mayLead: true` or `false`.

## How many lead at once
The lead cap says how many delegated leads may work at the same time. It starts at 1 until it is measured on a real laptop. Work over the cap is not refused: it waits in the agent's queue.
- **Settings tab:** the row "Leads at once" shows the cap, how many leads run and how many slots are free.
- `GET /api/agents/limits` gives `{ cap, running, free, max }`. `POST /api/agents/limits` with `{ leads }` changes the cap. Only you change it; each change is audited as `limits.change`.
- The cap lives in `<home>/control/limits.json`.

## Track record (P6-153)
Each row of `GET /api/agents` carries `reliability`, and the answer has `roles` with the same facts joined by role. They come from the tasks, delegations, receipts and review log ZenArch recorded itself, never from a model's opinion.
- **Finished:** done tasks plus delegations that ended with the lead gone and no report.
- **Verified:** a done task whose receipt holds proof ZenArch recorded (a file edit, a command or a diff) and that no review failed. **Claimed done, no proof:** every other done task, including one you closed with no evidence.
- **Sent back:** reviews that returned a task. **Stopped, no report:** delegations that ended `gone`. **Average time:** from the hand-off to done.
- Under five finished tasks the row says "new, no score yet" and the plan treats it as unscored. The Agents tab shows the counts as words, never a colour or a grade.
- `bestFor(role, rows)` in `src/core/reliability.ts` is what the plan (P7-090) calls for `who.kind: any`: a scored agent first, then the higher verified share, fewer send-backs, fewer stops, a free lead slot, then the smaller id. A live session needs your "may lead" mark.

## Not built yet
- Handing a task to a lead (rows P3-032 to P3-035) waits for the policy engine (P2-032).

Code: `src/core/register.ts` (pure), `src/core/reliability.ts` (pure), `src/server/agents-route.ts`, `ui/src/components/Agents.tsx`.
