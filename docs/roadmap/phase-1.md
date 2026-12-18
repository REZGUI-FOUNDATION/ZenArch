# Phase 1: Operations picture

**State:** built, shipped as the 0.1.0 public preview; the exit week is next. **Tasks:** [tasks/phase-1.md](../../tasks/phase-1.md). Levels and statuses: [README.md](README.md).

## Goal
See all your agent work from one screen, read only: interactive agent sessions and an agent company side by side, what waits for you, quota and cost, and an audit you can trust.

## In this phase
- The core: plugin loader, event bus, storage, hash-chained audit.
- Hook sensors with secret redaction, a status-line quota reader.
- Adapters for one interactive agent tool (Claude Code) and one agent company (Paperclip), read only.
- The web UI, the `zenarch` command, a read-only MCP server, Arabic and RTL.

## Not in this phase
- Answering or giving orders (phases 2 and 3). Everything here only reads.

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M1-1.1 | Repository skeleton | Rules, CI, license, contribution path | [#22](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/22) closed | ✅ done | - |
| M1-1.2 | Plugins and event bus | Plugin registry, manifest, layered config, event bus | [#25](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/25) closed | ✅ done | - |
| M1-1.3 | Storage and audit | Daily JSONL, rebuildable SQLite index, hash-chained audit | [#29](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/29) closed | ✅ done | - |
| M1-1.4 | Sensors | Observer hook, heartbeat, secret scanner, status-line wrapper | [#32](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/32) closed | ✅ done | - |
| M1-1.5 | Claude Code adapter | Session reader, watcher, tool discovery, `zenarch setup` | [#38](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/38), [#43](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/43) closed | ✅ done | - |
| M1-1.6 | Status and needs-you | Three-state status, the needs-you list, the situation report | [#47](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/47) closed | ✅ done | - |
| M1-1.7 | Agent company adapter | Paperclip agents next to sessions, read only | [#56](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/56) closed | ✅ done | - |
| M1-1.8 | Local server | Read-only server on `127.0.0.1` with token and origin checks | [#61](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/61) closed | ✅ done | - |
| M1-1.9 | Web UI | Command screen, tabs, levels, brand redesign | [#68](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/68), [#88](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/88) closed | ✅ done | - |
| M1-1.10 | CLI, MCP and acceptance | `zenarch status`, read-only MCP server, demo data, acceptance test, PRIVACY.md | [#104](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/104) closed | ✅ done | - |
| M1-A | Release 0.1.0 | The package on npm, a tag and a GitHub Release, then a week of real use | Published after the maintainers' final yes; the exit week passes | 🔨 doing | P1-001 to P1-004 |
| M1-B | One-click open | A desktop icon opens the cockpit signed in; it starts at login with no window | Live checks pass on Windows, Linux and macOS | 🔨 doing | P1-010 to P1-020 |
| M1-C | Chat | The chat answers in your language and works like Claude's chat: same composer, model picker, features not built yet shown grey with their phase | P1-033 to P1-036 merged and checked live | 🔨 doing | P1-030 to P1-049 |
| M1-D | Easy install | One line installs, gets Node when missing, shows our brand and opens the cockpit; Claude Code connects from the browser | P1-060 to P1-063 merged and checked on a clean Windows PC | 🔨 doing | P1-060 to P1-069, P1-102 to P1-106 |

## Exit conditions
From [ROADMAP.md](../../ROADMAP.md), phase 1.

| Condition | How it is measured | Milestone |
|---|---|---|
| Used for 7 days in a row, frictions filed as issues | The exit week (P1-004) | M1-A |
| Observation hook median under 150 ms, never blocks | `node scripts/bench-hook.mjs` fails at 150 ms or more | M1-1.4 |
| Idle core under 500 MB | Measured on the reference laptop ([#67](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/67)) | M1-1.8 |
| Zero secrets in the event log on the test fixtures | `test/fixture-redaction.test.ts`, `test/secrets.test.ts` | M1-1.4 |
| CI green on Windows, macOS and Linux | `.github/workflows/checks.yml` | all |

## Decisions waiting for the maintainers
- P1-002 the final yes to publish 0.1.0
- P1-020 a live check after a real Windows login
