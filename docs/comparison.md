# ZenArch compared with similar projects

**Date of the facts: 2026-12-10.** Projects change quickly; check the source before relying on a row. Found a wrong or outdated row? [Fix it in 10 minutes](../CONTRIBUTING.md#fix-something-in-10-minutes).

## Method
- We read each project's public repository (README, license, recent commits and issues) through the GitHub API on the date above. Nothing was installed or run.
- Stars are a snapshot, not a quality score.
- "How it runs Claude Code" describes the mechanism, not a judgment of the project. ZenArch's own rule is to use Claude Code only as the unmodified interactive tool on a subscription, so we note the difference.
- Unknowns are marked `[TO VERIFY]`. We do not guess.

## Be aware: ZenArch is pre-release
ZenArch has **a 0.1.0 public preview, read only**. Its column describes what it is designed to do, not what it does today. Every project below ships working software now; that is an advantage they have over us.

## Summary
| Project | Stars | Platforms | How it runs Claude Code | Scope | License |
|---|---|---|---|---|---|
| **ZenArch** (this project) | n/a | Windows, macOS, Linux (local web app); phone through the same page (planned) | Reads the unmodified interactive Claude Code (hooks, session files); no keys | One board above many agents and agent companies | MIT |
| supabitapp/supacode | 2404 | macOS 26 only | Interactive, in a terminal, with hooks | Sessions of coding agents on one Mac | FSL `[TO VERIFY]` exact variant |
| colinhacks/frizz | 37 | Windows and others | Agent SDK | Agent sessions with a "needs you" queue | `[TO VERIFY]` |
| aws-samples/sample-aidlc-command-center | 39 | Windows and others (Bun) | Does not run it; read-only view | Read-only dashboard for one methodology | MIT-0 |
| JohnRiceML/clawport-ui | 900 | Windows (needs OpenClaw) | API key through the OpenClaw gateway | UI for OpenClaw agents | `[TO VERIFY]` |
| abhi1693/openclaw-mission-control | 4103 | Linux, macOS (Docker) | Through OpenClaw | Mission control for OpenClaw (archived) | `[TO VERIFY]` |
| Fallomai/openui | 171 | Limited on Windows | Interactive, with hooks | Agent session UI | `[TO VERIFY]` |
| PermaShipAI/nexus | 58 | Node.js | `claude -p` with permission checks skipped | Autonomous agent pipeline | `[TO VERIFY]` |
| nvlab-pro/ai-command-center | 33 | macOS only | `claude -p` with permissions bypassed | Agent command center with phone access | `[TO VERIFY]` |
| Hredo/ai-command-center | 10 | Windows (Electron) | Interactive in a terminal, plus API keys | Desktop command center | `[TO VERIFY]` |
| Aayush-1205/OmniCommand | 0 | Windows | API keys | Command center | `[TO VERIFY]` |
| kaannsaydamm/OmniCommanderMCP | 0 | All | Not an agent runner (MCP server) | MCP tools | `[TO VERIFY]` |

## Where others are ahead of ZenArch today
- **They ship.** All of them have working code; ZenArch 0.1.0 is a read-only preview, with no approvals or actions yet.
- **supacode** is fast, polished and has many contributors and frequent releases. Its hooks-to-status design is the reference for our Phase 1.
- **frizz** already has a "needs you" queue and option cards, runs on Windows, and releases very often.
- **aidlc** shows a clean read-only dashboard: every problem linked to its file and line, missing values shown as "not recorded" instead of guessed.
- **nvlab** already approves from the phone with end-to-end encryption and device pairing.

## Where ZenArch aims to be different
- **Above many tools at once**, including agent companies, in one report format. The projects above each manage one tool or one kind of session.
- **Native, no keys.** Several projects run Claude Code through `claude -p`, the Agent SDK or API keys. ZenArch reads the interactive tool as its provider intends.
- **Weak PC first, every OS.** One local web app on `127.0.0.1`; no Docker, Postgres or Redis in the core.
- **No telemetry**, and Arabic (RTL) plus English in the interface.

## Sources
Public GitHub repositories of each project, read on 2026-12-10:
- https://github.com/supabitapp/supacode
- https://github.com/colinhacks/frizz
- https://github.com/aws-samples/sample-aidlc-command-center
- https://github.com/JohnRiceML/clawport-ui
- https://github.com/abhi1693/openclaw-mission-control
- https://github.com/Fallomai/openui
- https://github.com/PermaShipAI/nexus
- https://github.com/nvlab-pro/ai-command-center
- https://github.com/Hredo/ai-command-center
- https://github.com/Aayush-1205/OmniCommand
- https://github.com/kaannsaydamm/OmniCommanderMCP
