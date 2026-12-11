# ZenArch

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/REZGUI-FOUNDATION/ZenArch/badge)](https://scorecard.dev/viewer/?uri=github.com/REZGUI-FOUNDATION/ZenArch) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Use your AI tools natively, without API keys, under one board that sits above all of them, on any OS, even a weak PC.**

*ZenArch (say "Zen-Arc") — Artificial Superintelligence Central Command — is the human gateway to AI: every agent comes to you, and you stay in command.*

> **The core is MIT and free, forever.** Anyone can use it, and anyone can help build it.

**Status:** early. We are in Phase 0 (proofs) and starting Phase 1 (read-only status). The technology stack was locked by the foundations study on 11/12/2026 (see "How it is built"); the roadmap is being rebuilt on it. Nothing here is ready for daily use yet. See [ROADMAP.md](ROADMAP.md).

## The promises
| Promise | What it means | How we keep it |
|---|---|---|
| **Native, no keys** | Each agent runs the way its provider intends, on your own subscription. For Claude, that is the unmodified interactive Claude Code. | ZenArch never asks for API keys, never stores subscription tokens, never routes a model through a proxy, never rotates accounts. |
| **One board above all your tools** | One screen for every agent, every agent company and every machine you run. | Small adapters turn each tool's own signals into one report format. |
| **Extensible** | A tiny core; everything else is a plugin. | The core is only a loader, an event bus, a policy engine, an audit log and storage. Adapters, tabs and sensors are plugins. |
| **Runs on a weak PC** | The core runs on a dual-core laptop with 8 GB RAM. | Files, hooks, SQLite and a watcher that spends no tokens. No Postgres, Redis or Docker in the core. Measured idle core: about 60 MB RAM; hook start about 0.1 s median (spike on an i3-7100U, 11/12/2026, `_tests/zen_stack_spike`). |

## If you want to understand the problem
Your work is spread across many AI tools: coding agents in terminals, agent companies with their own task boards, chat apps, files. Each one asks you to come to it. You lose time switching, and you miss what is waiting for your decision.

## If you want to see the idea
One place where every agent comes to you, the way subordinate commanders report to a single commander:

- **One screen** shows every agent ("CEO") in one row, with a simple status: working, needs you, done.
- **One "Needs you" column** holds everything that waits for a human decision, with ready-made options. Everything else is summarized.
- **One report format** (the situation report) for every agent, whatever tool it runs on: who, status, what was done (with evidence), blocker, request, cost.
- **You stay in command.** Every action is logged, nothing runs in secret, and the last word is always the human's.

ZenArch does **not** replace your tools. It reads them, directs them, and brings up only what needs you.

## If you want to know how it is built
ZenArch is **one universal local web app**, not one app per operating system.

```
   Your browser on the PC           Your phone (paired)           A server (optional)
            \                               |                          /
             \______________________________|_________________________/
                                            |
                         ZenArch server: Node.js + TypeScript, listens on 127.0.0.1
                         (the dashboard is a live view; it stores no work data)
                                            |
                 ------------------ adapters (one small file per tool) -----------------
                 |                    |                     |                         |
     Orchestrators          Harnesses             Providers / gateways     Bots
     (agent companies)      (interactive agent    (models and routers)     (chat bots)
                            sessions)
```

- **Stack (locked 11/12/2026).** Node.js 24 LTS (minimum) and TypeScript. Storage is the built-in `node:sqlite` as a rebuildable index, plus append-only JSONL event files, under `~/.zenarch`. The interface is React 19 + Tailwind 4 with shadcn-style components, built with Vite into static files that the server serves. No Next.js server, no Electron, no `better-sqlite3` or `node-pty` in the core.
- **Everything is a plugin.** The core is five parts: loader, event bus, policy engine, audit log and storage. Adapters, tabs and sensors are plugins with declared permissions that the core enforces. The policy engine and the deny list are never plugins.
- **Secrets redaction (Phase 1).** Secrets are redacted before anything is stored or displayed, starting in the first phase.
- **The browser is the only platform (decided 11/12/2026).** Everything you see and use runs in a web page, so ZenArch works wherever a browser works. There are no native desktop apps (no Electron, no Tauri). A small Node.js core service runs next to your agents (same code on Windows, macOS and Linux) because hooks and session files are local. A phone uses the same page later, in its browser or installed as a PWA.
- **Everything is a Plugin.** The core stays tiny (plugin loader, event bus, policy engine, audit, storage). Tabs, adapters, leads and sensors are plugins. Shape ZenArch to your own philosophy with ready-made profiles, or build your own; the most requested community plugins can be adopted into the official bundle (with their authors, under MIT).
- **Local by default.** The server binds to `127.0.0.1`. Nothing is reachable from outside unless you turn it on.
- **Phone access (planned, Phase 3).** The same page, opened from your phone after device pairing. Remote access is off until paired; it fails closed.
- **Server deployment (planned).** The same app can run on a server you control. Binding beyond `127.0.0.1` will require authentication.

### The layers under ZenArch, by role
ZenArch does not target one product. It talks to **roles**; any tool that fills a role can join through an adapter.

| Layer (role) | What it does | How ZenArch connects | How it reports up |
|---|---|---|---|
| Orchestrators (agent companies) | Many agents organized with tasks, roles and approvals | MCP or the orchestrator's own API | Approvals, tasks and their results |
| Harnesses (interactive agent sessions) | One agent works in a terminal or editor on your machine | The tool's official hooks, its session files, or ACP | Status events and session logs |
| Providers and gateways | Models and the routers in front of them | A CLI, ACP or an OpenAI-compatible endpoint | Usage, quota and results |
| Bots | Chat bots that act for you | The bot's own API or webhook | Messages and approvals |

Your machine (files, git, logs, schedules) joins as a sensor plugin: a watcher that spends no tokens and reports file and git events. Protocol agents (A2A) connect through whichever family fits.

Every new tool joins through one small adapter plugin and a minimal contract: **register, heartbeat, status, result.** Adapters, tabs and sensors are plugins with declared, enforced permissions; the policy engine and the deny list are never plugins.

**Examples (not an exhaustive list, and not endorsements).** Harnesses: Claude Code, Codex CLI, Gemini CLI, OpenCode. Orchestrators: Paperclip and similar. Providers and gateways: model routers. Bots: chat bots. Any agent that publishes an A2A AgentCard can also join. If your tool fills one of these roles, [request an adapter](.github/ISSUE_TEMPLATE/adapter_request.yml).

## If you want to know the principles
1. **Above, not instead.** ZenArch reads and directs; it does not duplicate what a tool already does.
2. **The dashboard stores nothing.** It is a live view over local files, logs and git, so it can be replaced without losing data. The SQLite database is only a rebuildable index, next to an audit log of ZenArch's own actions.
3. **Native first.** Each agent is used the way its provider intends. No keys, no proxy, no token storage, no account rotation.
4. **Management by exception.** You see what needs you, not everything that happened.
5. **Scripts for numbers, AI for judgment.** Status, quotas and metrics come from scripts that spend no tokens.
6. **Build small.** A few sections first; a new one only when the previous one is used.
7. **Manual, then assisted, then automatic.** No task becomes automatic before the first two steps.
8. **The human sees everything.** No hidden orders; every action is logged.
9. **Privacy fails closed.** If the allowed path breaks, ZenArch stops and warns; it never sends data elsewhere silently. No telemetry. The app never auto-updates itself.
10. **No "done" without evidence.** Facts are kept apart from assumptions.
11. **Light, for everyone.** The core runs on a weak laptop. Heavy features are optional add-ons.
12. **Rolling development.** We use ZenArch while we build it; essentials before extras.
13. **The tool is yours.** Public roadmap, and contributors credited by name.

## If you want to know what ZenArch builds (and what it does not)
**We build:** the unified situation-report format, small adapters that turn each tool's signals into it, the "Needs you" rules, the web dashboard (simple mode by default, advanced modes on demand), and a chief-of-staff session you can talk to.

**We do not build:** task management inside companies, code editors or terminals, models, or a model gateway. Those exist; ZenArch connects to them.

## If you want to try it
Nothing to install yet.

**Target for the first release (not available yet):** two commands, then a page in your browser.

```
npm install -g zenarch
zenarch
```

Then open `http://127.0.0.1:3700`. (Package name `zenarch` was free on npm on 10/12/2026; it is reserved at the first release.)

Until then: watch or star the repository and read the [roadmap](ROADMAP.md).

## If you want to compare ZenArch with other tools
See [docs/comparison.md](docs/comparison.md): a dated, sourced comparison with similar projects, including where they are ahead of us.

## If you want to contribute
Contributions are welcome, from humans and from humans working with AI agents.

| You want to... | Start here |
|---|---|
| Fix something small in 10 minutes | [CONTRIBUTING.md, "Fix something in 10 minutes"](CONTRIBUTING.md#fix-something-in-10-minutes) |
| Report a bug | [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml) |
| Propose a feature | [Feature request](.github/ISSUE_TEMPLATE/feature_request.yml) |
| Ask for a tool to be supported | [Adapter request](.github/ISSUE_TEMPLATE/adapter_request.yml) |
| Work with an AI agent | [AGENTS.md](AGENTS.md) (the single source of rules for agents) |
| See what is planned and where help fits | [ROADMAP.md, "For contributors"](ROADMAP.md#for-contributors) |

Every commit is signed off (DCO, no CLA). Every change adds a small file in [changelog.d/](changelog.d/README.md) instead of editing the changelog.

## If you are reviewing security
- Read [SECURITY.md](SECURITY.md). Never report a vulnerability in a public issue.
- Supply chain: GitHub Actions are pinned to full commit SHAs, workflows run with least-privilege permissions, and CodeQL, gitleaks and Dependabot run on the repository ([.github/workflows/](.github/workflows/)).
- Code reuse: we write our own code from ideas. Any code copied from another project is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## If you are an AI agent reading this repository
Start with [llm.txt](llm.txt), then [AGENTS.md](AGENTS.md).

## Languages
English and Arabic. Other languages are welcome when a team of native speakers joins to build and keep them up to date (for example, a Chinese team for Chinese).

## Core team
- **Founder and maintainer:** [@reztahardz](https://github.com/reztahardz)
- **AI co-developer:** Claude (Anthropic), used natively under Anthropic's terms.

We build in very small parts. Each part goes to a small team of agents and is reviewed by someone other than its author. Volunteers are welcome on any part.

### Built with AI, proudly
ZenArch is built with AI agents, and we say so in the open. Agents write and review much of the work; a human owns, reads and tests every change before it merges. Each commit an agent helped with carries a `Co-authored-by:` line, so the credit is in the history, not hidden. The rules agents follow are in [AGENTS.md](AGENTS.md).

## Contributors
Every contributor is credited by name here, in each changelog line, and in the release notes.

Humans, AI agents and bots that do real work are all credited. Code, docs, ideas, tests and reviews all count: the [all-contributors](https://allcontributors.org) bot adds you to the list below.

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tbody>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/reztahardz"><img src="https://avatars.githubusercontent.com/u/363271121?v=4&size=80" width="80px" height="80px" alt="reztahardz"/><br /><sub><b>reztahardz</b></sub></a><br /><a href="#projectManagement-reztahardz" title="Project Management">📆</a> <a href="#maintenance-reztahardz" title="Maintenance">🚧</a> <a href="#ideas-reztahardz" title="Ideas, Planning, & Feedback">🤔</a> <a href="https://github.com/REZGUI-FOUNDATION/ZenArch/commits?author=reztahardz" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://anthropic.com/claude-code"><img src="https://avatars.githubusercontent.com/u/81847?v=4&size=80" width="80px" height="80px" alt="Claude"/><br /><sub><b>Claude</b></sub></a><br /><a href="https://github.com/REZGUI-FOUNDATION/ZenArch/commits?author=claude" title="Code">💻</a> <a href="https://github.com/REZGUI-FOUNDATION/ZenArch/commits?author=claude" title="Documentation">📖</a> <a href="#infra-claude" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="#research-claude" title="Research">🔬</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/features/security"><img src="https://avatars.githubusercontent.com/u/27347476?v=4&size=80" width="80px" height="80px" alt="Dependabot"/><br /><sub><b>Dependabot</b></sub></a><br /><a href="#maintenance-dependabot" title="Maintenance">🚧</a> <a href="#security-dependabot" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://www.coderabbit.ai/?utm_source=cr_org&utm_medium=github"><img src="https://avatars.githubusercontent.com/u/132028505?v=4&size=80" width="80px" height="80px" alt="CodeRabbit"/><br /><sub><b>CodeRabbit</b></sub></a><br /><a href="https://github.com/REZGUI-FOUNDATION/ZenArch/pulls?q=is%3Apr+reviewed-by%3Acoderabbitai" title="Reviewed Pull Requests">👀</a></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

Everyone with a commit, generated by [contrib.rocks](https://contrib.rocks):

[![Contributors](https://contrib.rocks/image?repo=REZGUI-FOUNDATION/ZenArch)](https://github.com/REZGUI-FOUNDATION/ZenArch/graphs/contributors)

## License
Community edition: [MIT](LICENSE). Copyright (c) 2026 REZGUI-FOUNDATION. **The core is MIT and free, forever.** Third-party code, if any: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
