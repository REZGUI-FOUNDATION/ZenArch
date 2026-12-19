# ZenArch compared with similar projects

**Date of the facts: 2026-12-10.** Projects change quickly; check the source before relying on a row. Found a wrong or outdated row? [Fix it in 10 minutes](../CONTRIBUTING.md#fix-something-in-10-minutes).

## Method
- We read each project's public repository (README, license, recent commits and issues) through the GitHub API on the date above. Nothing was installed or run.
- Stars are a snapshot, not a quality score.
- "How it runs Claude Code" describes the mechanism, not a judgment of the project. ZenArch's own rule is to use Claude Code only as the unmodified tool on the user's own subscription: interactive for sessions and leads, headless (`claude -p`) only for the cockpit chat and plans (AGENTS.md rule 4), so we note the difference.
- Unknowns are marked `[TO VERIFY]`. We do not guess.
- The facts about other projects are from 2026-12-10. The facts about ZenArch come from its own code and docs on `main`, checked 2026-12-19: the chat in [chat.md](chat.md), plans in [plans.md](plans.md), rule 4 in [AGENTS.md](../AGENTS.md), the version in `package.json` and on npm (`npm view zenarch version`).

## Be aware: ZenArch is pre-release
ZenArch is a **public preview (0.2)**. It reads agent status, and it also acts: it answers permission requests under a policy and an audit log, keeps tasks, runs your own Claude Code headless for the cockpit chat with permission requests as cards ([chat.md](chat.md)), turns a goal into a plan you accept ([plans.md](plans.md)), has an emergency stop, and has an optional phone door. Some parts were not tried live: macOS and Linux desktop integration, a real phone, a real Telegram bot, a real GitHub share. See [PRIVACY.md](../PRIVACY.md). Every project below ships working software now; that is an advantage they have over us.

## Summary
| Project | Stars | Platforms | How it runs Claude Code | Scope | License |
|---|---|---|---|---|---|
| **ZenArch** (this project) | n/a | Windows, macOS, Linux (local web app; CI runs all three, desktop integration on macOS and Linux not tried live); phone through the same page (preview, not tried on a real phone) | Reads the unmodified interactive Claude Code (hooks, session files); runs the user's own binary headless (`claude -p`, own login) for the cockpit chat and plans, with permission requests as cards (board amendment 18/12/2026, [chat.md](chat.md)); starts interactive lead sessions in a terminal; no keys, no Agent SDK | One board above many agents and agent companies; reads, and can approve, with a policy and an audit log | MIT |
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
- **They ship.** All of them have working code; ZenArch 0.2 is a preview, and much of it has only been tried in a few setups.
- **supacode** is fast, polished and has many contributors and frequent releases. Its hooks-to-status design is the reference for our Phase 1.
- **frizz** already has a "needs you" queue and option cards, runs on Windows, and releases very often.
- **aidlc** shows a clean read-only dashboard: every problem linked to its file and line, missing values shown as "not recorded" instead of guessed.
- **nvlab** already approves from the phone with end-to-end encryption and device pairing.

## Where ZenArch aims to be different
- **Above many tools at once**, including agent companies, in one report format. The projects above each manage one tool or one kind of session.
- **Native, no keys.** Several projects run Claude Code through `claude -p`, the Agent SDK or API keys. ZenArch uses the user's own unmodified tool, as its provider allows: it reads it, can start an interactive session, and runs the same binary headless (`claude -p`) on the user's own login only for the cockpit chat and plans (board amendment 18/12/2026). It never uses the Agent SDK packages, keys or tokens.
- **Weak PC first, three OS.** One local web app on `127.0.0.1`; no Docker, Postgres or Redis in the core. Windows is the most tried; macOS and Linux desktop integration is not tried live.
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
