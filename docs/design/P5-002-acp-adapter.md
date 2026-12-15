# P5-002: a generic ACP adapter

Task [P5-002](../../tasks/phase-5.md), milestone M5-B. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
Each interactive agent CLI needs its own adapter today. The Agent Client Protocol (ACP) is one protocol many agents speak, so one adapter could cover several. Milestone M5-B: two ACP tools show in a test.

## Facts
Read 15/12/2026 from the ACP repository on GitHub (agentclientprotocol.com was not reachable from the cloud run):
- JSON-RPC 2.0, newline-delimited over stdio; the only defined transport; protocol version `1` ([transports.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v1/transports.mdx)).
- "The client launches the agent as a subprocess" (same page). Attaching to an agent already running in a terminal is not described [TO VERIFY].
- Methods: `initialize`, `session/new`, `session/load`, `session/prompt`, `session/cancel`; the agent sends `session/update` notifications and asks `session/request_permission` ([prompt-turn.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v1/prompt-turn.mdx), [tool-calls.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v1/tool-calls.mdx)).
- Agents listed with an ACP command include Gemini CLI (`gemini --acp`) and OpenCode (`opencode acp`); Claude appears as "Claude Agent SDK" through an adapter ([agents.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/get-started/agents.mdx)).

## What this means for ZenArch
- To use ACP, ZenArch becomes the client: it starts the agent and holds the chat. That is a new kind of launch, not a read of a session the user started.
- Claude through ACP goes through an Agent SDK adapter. AGENTS.md rule 4 refuses the Agent SDK, so **Claude is never run through ACP**. Claude Code stays on its own adapter (hooks and session files).
- Status comes from `session/update` signals (tool call status, plan, messages), never from a screen (rule 13).

## Options
1. **ACP client for agents that ship an ACP mode themselves** (for example `gemini --acp`, `opencode acp`), started from the cockpit like a chat, never through an SDK adapter that needs a key.
2. **No ACP launch;** wait for a way to observe an ACP session another client started.
3. **Adapters per tool** instead of ACP.

## Recommendation: option 1, behind a board choice (question Q11)
- `src/adapters/acp/`: `rpc.ts` (stdio JSON-RPC, line limit 1 MiB, refuses unknown methods from the agent), `fold.ts` (pure: `session/update` → working / idle / stuck / needs-you), `plugin.ts` (one process per chat, journals `acp.update` records with redacted text).
- `session/request_permission` becomes a decision card (`docs/decisions.md`). No answer from the human means "reject"; ZenArch never answers "allow" on its own.
- `fs/*` and `terminal/*` requests from the agent are refused in the first version (the agent uses its own tools).
- A list of allowed agent commands in the control state, edited only by the human.

## Entity changes
"ACP agent" entries (name, command, args, folder) in `<home>/control/acp-agents.json`. Rows join the agent register with `source: "acp"`.

## Security under the policy engine and rule 14
Every launch is audited with its command and folder. Permission answers go through the decision route (human only). The agent's messages pass the send gate before any other destination. No key is stored: an agent that needs one handles its own sign-in.

## Tests
A fake ACP agent (a small Node script speaking the protocol) for: start, prompt, updates folded to states, a permission request turned into a card, no answer means reject, unknown methods refused, process exit turns idle.

## Split
Rows P5-026 to P5-030 in [tasks/phase-5.md](../../tasks/phase-5.md). Launching ACP agents at all: board question Q11.
