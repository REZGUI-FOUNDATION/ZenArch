# ZenArch as an MCP server (read only, except in channel mode)

`zenarch mcp [--home <dir>]` starts a Model Context Protocol server on stdio. It lets an agent ask ZenArch what is going on. It is **read only, except in channel mode** (see below): outside channel mode no tool changes anything, and it does not create the data home. It speaks over **stdio only** (newline-delimited JSON-RPC, one message per line); there is no network listener. Spec: https://modelcontextprotocol.io/specification/2025-11-25 (see the lifecycle and transports pages).

## Tools
| Tool | Arguments | Returns |
|---|---|---|
| `zenarch_situation_report` | `format`: `markdown` (default) or `json` | The situation report |
| `zenarch_needs_you` | none | JSON: sessions that need a human, and companies with pending approvals |
| `zenarch_pending_decisions` | none | JSON: permission requests that wait for an answer in ZenArch, oldest first, with their age in seconds (tool input as redacted by the hook; project name only, no full path) |
| `zenarch_recent_activity` | `limit`: integer 1 to 100 (default 30) | JSON: the newest activity items |
| `zenarch_agents` | none | JSON: the agent register: each interactive session and agent-company agent, its heartbeat (`live`, `quiet`, `unknown` or `gone`: unknown when no end signal came and it went quiet, gone only after an end signal; from its last signal) and the number of ready tasks in its queue (project name only, no full path) |
| `zenarch_open_problems` | none | JSON: the problems open now, newest first: code, level, one plain sentence, what ZenArch does about it, count and times (no message, path or key) |
| `zenarch_help` | `topic`: a topic or a question, 1 to 300 characters | The best 1 to 3 passages of the ZenArch handbook with their page (the files of the package; no data home needed) |
| `zenarch_health` | none | JSON: the health as far as the data home shows it: open problems, the stop switch, whether a server was recorded. It does **not** run the checks: the live state of each part is in the running server's memory, so the answer says so and points to the Health page or `zenarch repair` |

There is no settings tool in the MCP server: the settings text of the local assistant is not offered here (a tool that names a gateway or a key is not worth the risk for a session that may forward results to its provider).

Every tool above carries `readOnlyHint: true`. A bad argument is a JSON-RPC error (-32602); a tool that fails returns a normal result with `isError: true`. Batches are refused (-32600).

## Protocol versions
The server answers `initialize` with the client's requested version when it is one of `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, and with `2025-11-25` otherwise. It declares the `tools` capability only.

## Add it to Claude Code
```
claude mcp add zenarch -- zenarch mcp
```

## Channel mode
With `ZENARCH_CHAT=1` and a `CLAUDE_CODE_SESSION_ID` in the environment, the same process also links to its Claude Code session, forwards messages from the cockpit chat as `notifications/claude/channel`, and offers one more tool, `zenarch_reply`, which appends a reply to the chat outbox of that session.

Channel mode also lists the write tools `zenarch_task_create`, `zenarch_task_edit`, `zenarch_task_move`, `zenarch_lock_take` and `zenarch_lock_release` (P3-042), `zenarch_report_task` (P3-034) and `zenarch_ask_human` (P3-035), which only the session a task was handed to may call. Each one is an action with the source `agent` and its Claude Code session id as the agent id: it goes through the event bus, the policy engine and the audit log, and runs only when the policy allows it. With no autonomy rule the policy asks, so the tool writes nothing and says so; a refused call returns the rule and the reason. Without `ZENARCH_CHAT=1` none of this runs. How to start it and what it stores: [chat.md](chat.md).

## The skill for interactive sessions
`zenarch channel --yes` (or `--yes --no-admin`, which the installers use since 19/12/2026: no administrator prompt, no channel) writes the local plugin with one skill, `plugins/zenarch/skills/zenarch/SKILL.md` in `<home>/claude-marketplace`. It tells a Claude Code session what ZenArch is, that ZenArch sees the session through hooks, which tools to call (`zenarch_help` first when unsure, then `zenarch_needs_you`, `zenarch_open_problems`, `zenarch_health`) and that it never changes ZenArch settings itself. The folder layout (`skills/<directory>/SKILL.md` with a `description`, loaded when the request matches) is from the official page "Add components to a plugin", https://code.claude.com/docs/en/plugins/components.md (section Skills, read 18/12/2026). `claude plugin uninstall zenarch@zenarch-local` removes it with the plugin. [TO VERIFY] in a live Claude Code session: that the skill is offered after install (not run here).

## For other agents: `zenarch help`
Any agent that can run a shell command can ask the handbook directly: `zenarch help <question>` prints the same passages as `zenarch_help`, reads only the files of the package, needs no server and no data home, and exits 1 when nothing matches. `zenarch help` alone lists the commands.

## Privacy
The tool results are returned to the calling agent, which may send them to its model provider. The situation report can name your projects and sessions. ZenArch itself sends nothing anywhere.
