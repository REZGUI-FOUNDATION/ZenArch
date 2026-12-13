# ZenArch as an MCP server (read only)

`zenarch mcp [--home <dir>]` starts a Model Context Protocol server on stdio. It lets an agent ask ZenArch what is going on. It is **read only**: no tool changes anything, and it does not create the data home. It speaks over **stdio only** (newline-delimited JSON-RPC, one message per line); there is no network listener. Spec: https://modelcontextprotocol.io/specification/2025-11-25 (see the lifecycle and transports pages).

## Tools
| Tool | Arguments | Returns |
|---|---|---|
| `zenarch_situation_report` | `format`: `markdown` (default) or `json` | The situation report |
| `zenarch_needs_you` | none | JSON: sessions that need a human, and companies with pending approvals |
| `zenarch_recent_activity` | `limit`: integer 1 to 100 (default 30) | JSON: the newest activity items |

All three carry `readOnlyHint: true`. A bad argument is a JSON-RPC error (-32602); a tool that fails returns a normal result with `isError: true`. Batches are refused (-32600).

## Protocol versions
The server answers `initialize` with the client's requested version when it is one of `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, and with `2025-11-25` otherwise. It declares the `tools` capability only.

## Add it to Claude Code
```
claude mcp add zenarch -- node <path-to-repo>/src/cli/zenarch.ts mcp
```

## Privacy
The tool results are returned to the calling agent, which may send them to its model provider. The situation report can name your projects and sessions. ZenArch itself sends nothing anywhere.
