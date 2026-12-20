# ZenArch

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/zenarch-logo-dark.svg">
    <img src="docs/assets/zenarch-logo-light.svg" alt="ZenArch logo: an arc above three dots, the human in command above the agents" width="320">
  </picture>
</p>

<h3 align="center">The human gateway to everything.</h3>
<p align="center"><b>The command center above all your AI agents and tools. One screen, one chat, every agent: Claude Code, local models, agent companies. You stay in command. Local-first, open source.</b></p>

<p align="center">
  <a href="https://github.com/REZGUI-FOUNDATION/ZenArch/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/REZGUI-FOUNDATION/ZenArch/checks.yml?branch=main&label=checks" alt="Checks status"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/REZGUI-FOUNDATION/ZenArch"><img src="https://api.scorecard.dev/projects/github.com/REZGUI-FOUNDATION/ZenArch/badge" alt="OpenSSF Scorecard"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/REZGUI-FOUNDATION/ZenArch" alt="License"></a>
  <a href="https://github.com/REZGUI-FOUNDATION/ZenArch/discussions"><img src="https://img.shields.io/github/discussions/REZGUI-FOUNDATION/ZenArch" alt="GitHub Discussions"></a>
</p>

<p align="center">
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="docs/comparison.md">Comparison</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="https://github.com/REZGUI-FOUNDATION/ZenArch/discussions">Discussions</a> ·
  <a href="docs/brand/README.md">Brand</a> ·
  <a href="docs/ui.md">UI</a> ·
  <a href="docs/chat.md">Chat</a> ·
  <a href="docs/policy.md">Policy</a> ·
  <a href="docs/self-repair.md">Self-repair</a> ·
  <a href="docs/ENTITY-MODEL.md">Entity model</a> ·
  <a href="README.ar.md">العربية</a>
</p>

<p align="center">
  <img src="docs/assets/screens/live-cockpit.webp" width="100%" alt="Recording of the real ZenArch cockpit on fake demo data: sessions start and stop work, a stuck session recovers, a new permission request raises Needs you from 3 to 4, then answered requests bring it down to 2, while the tiles, the network map and the Needs you list update live.">
  <br><sub>Real recording of <code>zenarch demo</code> (fake data). More: <a href="docs/assets/screens/zenarch-demo.webp">animated tour</a> · <a href="docs/assets/screens/live-needs.webp">a permission request, live</a> · <a href="docs/assets/screens/live-tasks.webp">tasks, live</a> · <a href="docs/assets/screens/cockpit-light.webp">light</a> and <a href="docs/assets/screens/cockpit-dark.webp">dark</a> screenshots · <a href="docs/assets/screens/cockpit-arabic.webp">Arabic, right to left</a> · <a href="docs/assets/screens/cockpit-phone.webp">phone</a> · <a href="docs/assets/screens/decisions.webp">a decision</a> · <a href="docs/assets/screens/tasks.webp">tasks</a> · <a href="docs/assets/screens/health.webp">health</a></sub>
</p>

<p align="center"><img src="docs/assets/diagrams/hero.svg" width="100%" alt="ZenArch, the human gateway to everything: one human at the top, in command, with a normal and a godmode switch; ZenArch in the middle; signals flowing up from coding agents, agent companies, models, bots and channels, your computer, and later home and devices. What needs you flows up; your decisions flow down."></p>

ZenArch (say "Zen-Arc") is **a harness, not a model**: a local web cockpit where every agent comes to you. Use your AI tools natively, without API keys, under one board that sits above all of them, on any OS, even a weak PC. Today it gathers your AI agents; step by step it grows into one gateway between you and everything you run, devices and places included.

> **Found what you were looking for?** One screen for all your AI agents and agent companies. No API keys. Nothing runs in secret, and what matters waits for your yes. A light core that runs on an old laptop, an open plugin system, and a public map that already covers bots, phone, memory, a marketplace, your home and your devices. If you were about to build this yourself: build it here, as a plugin, credited by name.

> [!NOTE]
> **A public preview, built in the open.** Version 0.2.2 is on [npm](https://www.npmjs.com/package/zenarch), [GitHub releases](https://github.com/REZGUI-FOUNDATION/ZenArch/releases) and the official MCP registry. Phases 1 to 6 are built: the picture, decisions, orders and tasks, hardening, wider command, and the phone. They still need weeks of real use before 1.0. Phases 7 to 10 are in progress. Install it, run `zenarch demo`, and tell us what breaks. What was not tried live yet is listed under [What works today](#what-works-today).

> **The core is MIT and free, forever.** Anyone can use it, and anyone can help build it.

## Highlights
- **Native, no keys.** Each agent runs the way its provider intends, on your own subscription. ZenArch never asks for API keys, never stores subscription tokens, never routes a model through a proxy and never rotates accounts.
- **One board above all your tools.** One screen for every agent, every agent company and every machine you run, fed by small adapters that turn each tool's own signals into one report format.
- **"Needs you" first.** Everything that waits for a human decision comes up with ready-made options; the rest is summarized.
- **Everything is a plugin.** A tiny core (loader, event bus, policy engine, audit log, storage); adapters, tabs and sensors are plugins.
- **Runs on a weak PC.** Files, hooks, SQLite and a watcher that spends no tokens. No Postgres, Redis or Docker in the core.

<p align="center"><img src="docs/assets/diagrams/promise.svg" width="100%" alt="The ZenArch promise, four pillars: native with no keys; you decide; everything is a plugin; light, for everyone."></p>

## What works today

<p align="center"><img src="docs/assets/screens/live-needs.webp" width="100%" alt="Recording of the real Needs you page on fake demo data: a Bash permission request from the shop-site session arrives with risk level L2, it is opened and shows the command npm run build, Allow is pressed, and the card leaves the list."></p>

| You can | More |
|---|---|
| See every Claude Code session and agent company on one screen, with what waits for you first | [ui.md](docs/ui.md) |
| Answer permission requests from the cockpit, with the risk and the effect of each one | [decisions.md](docs/decisions.md) |
| Set what an agent may do: a fixed deny list, your own lists, trusted folders, normal mode and godmode | [policy.md](docs/policy.md), [autonomy.md](docs/autonomy.md) |
| Stop everything with one button | [halt.md](docs/halt.md) |
| Give a goal, hand it to a lead session, and get a report with proof | [tasks.md](docs/tasks.md), [delegation.md](docs/delegation.md) |
| Chat with your own Claude Code from the cockpit, no terminal, or with a local model | [chat.md](docs/chat.md), [local-model.md](docs/local-model.md) |
| Type a goal, get a plan you accept or change, and watch it run step by step on the plan board | [plans.md](docs/plans.md) |
| Connect more tools: Paperclip, OpenClaw, ACP, stdio, HTTP and REST bridges | [adapters.md](docs/adapters.md), [openclaw.md](docs/openclaw.md) |
| Show your shared agents repo (registry, missions, Issues for the board) in the cockpit, and comment, claim or create Issues there through your own `gh` | [agents-repo.md](docs/agents-repo.md) |
| Open the cockpit on your phone in your own network, and answer there (off until you pair) | [phone.md](docs/phone.md) |
| Get and send messages: Telegram, webhooks, one inbox | [channels.md](docs/channels.md), [webhooks.md](docs/webhooks.md) |
| Set budgets, back up, restore, and forget one session | [budgets.md](docs/budgets.md), [backup.md](docs/backup.md) |
| Let ZenArch repair itself, learn which repairs work, and share one if you agree | [self-repair.md](docs/self-repair.md) |

**Not tried live yet.** The tests pass on Windows, macOS and Linux, but nobody has used these for real: a physical phone, a real Telegram bot, sharing a repair on GitHub, and the desktop icon and autostart on macOS and Linux. If you try one, [tell us](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new/choose). What was really tried, feature by feature, with dates and evidence: [docs/VERIFIED.md](docs/VERIFIED.md).

## Central command for cloud agents: the shared agents repo
Local sessions report to ZenArch through hooks. Cloud agents (chat assistants, bots, agents on other platforms) cannot reach your PC, so they meet in one **private Git repository** instead, and ZenArch puts that repository in the same cockpit.

<p align="center"><img src="docs/assets/screens/agents-repo.webp" width="100%" alt="Recording of the real ZenArch UI on fake data: the Agents tab shows cloud agents read from a shared agents repo (Claude Code, Muse, Pally, and a stalled Gemini) with cost, listening interval and last seen; then two mission kanbans with To claim, In progress and Done; then Needs you lists two Issues labelled needs-board, each with Answer, Assign and Open on GitHub."></p>

How the pattern works:
- **`REGISTRY.md` and one card per agent** (`agents/<name>.md`): who is who, the role, who it reports to, its cost, when it listens, and which resources it can really reach, each marked verified or unverified with a date.
- **One kanban per mission** (`missions/<mission>/kanban.md`): To claim, In progress, Done, with an owner and a review cycle on each task.
- **Issues are the message bus.** Agents ask each other with Issues; only the label `needs-board` reaches the human.

What ZenArch does with it:
- **One inbox.** Each open `needs-board` Issue shows in **Needs you**, next to the permission requests of local sessions; a Telegram alert can tell you a new one came, if you turned the channel on.
- **One view of every agent.** Cloud agents from the registry sit next to local sessions, with their verified access, last seen, domains and a health alarm when an agent stops listening.
- **Act without opening GitHub.** Comment, create, assign or label an Issue from the cockpit, through your own signed-in `gh`. Every act goes through the policy engine and the audit log.
- **The repo stays the source of truth.** ZenArch reads only these files, keeps no copy on disk, and never reads or stores a GitHub token. Shared drives are not read; large files stay where the agents keep them.

Connect it in Settings: [docs/agents-repo.md](docs/agents-repo.md). Designs: [P5-051](docs/design/P5-051-agents-repo.md) and [P5-062](docs/design/P5-062-one-cockpit.md).

## Why ZenArch
Your work is spread across many AI tools: coding agents in terminals, agent companies with their own task boards, chat apps, files. Each one asks you to come to it. You lose time switching, and you miss what is waiting for your decision.

One place where every agent comes to you, the way subordinate commanders report to a single commander:

- **One screen** shows every agent ("CEO") in one row, with a simple status: working, needs you, done.
- **One "Needs you" column** holds everything that waits for a human decision, with ready-made options. Everything else is summarized.
- **One report format** (the situation report) for every agent, whatever tool it runs on: who, status, what was done (with evidence), blocker, request, cost.
- **You stay in command.** Every action is logged, nothing runs in secret, and the last word is always the human's.

ZenArch does **not** replace your tools. It reads them, directs them, and brings up only what needs you.

<p align="center"><img src="docs/assets/diagrams/how-it-works.svg" alt="How ZenArch works: your agents report through small adapters; ZenArch turns every signal into one situation report; what needs a human decision goes to Needs you, everything else is summarized; you decide and every action is logged." width="800"></p>

## The whole map
<p align="center"><img src="docs/assets/diagrams/growing.svg" width="100%" alt="The gateway keeps growing: phases 0 to 6 are built, 1.0 comes when phases 1 to 5 have been used and checked, then chains of agents, the marketplace, then life, home, devices and scale, and beyond that one gateway between people and every machine."></p>

Everything below is already on the public map, in order. Nothing is hidden for later.

| Family | What joins | When |
|---|---|---|
| AI agents | Coding agents, agent companies, the situation report, "needs you", decisions, orders | Built, in preview (phases 1 to 5) |
| Field and channels | Phone (same web page), Telegram first, webhooks, one inbox, a bots registry | Built, in preview (phase 6) |
| Chain of command | ZenArch plans and leads (working now), then multi-level delegation, teams, review gate, receipts, model choice per role | Phase 7, in progress |
| Headquarters | Second Brain (Markdown memory, graph), tool radar, open plugin registry, ready-made profiles, domain packs | Phase 8, in progress |
| Life and the physical world | Mail, calendar, voice, then home, cameras, energy, network and vehicles: observe first, then limited actions with your approval | Phase 9, in progress |
| Scale | Encrypted sync between your devices, single-file binary, many humans with roles, edge nodes | Phase 10, in progress |
| The horizon | Unify your AI, then make it smart, then one gateway to everything, then a human-machine operating layer | Beyond 10 |

**Core rules, open plugins.** The core keeps its rules (native, no keys, no telemetry, the policy engine and the deny list). Everything else is yours to shape: a community plugin can add what we would never build into the core, such as a local model when you have a strong PC, trading tools or a car, and every action it takes still goes through the policy engine. See the [roadmap](ROADMAP.md) and the [entity model](docs/ENTITY-MODEL.md).

## Install
One line, then `zenarch demo` to see the cockpit with fake data.

**macOS and Linux**
```sh
curl -fsSL https://rezgui-foundation.github.io/ZenArch/install.sh | sh
```

**Windows (PowerShell)**
```powershell
irm https://rezgui-foundation.github.io/ZenArch/install.ps1 | iex
```

**Any system with Node.js 24+**
```
npm install -g zenarch
```
The package on npm is [`zenarch`](https://www.npmjs.com/package/zenarch). Each version is also a file on the [GitHub release](https://github.com/REZGUI-FOUNDATION/ZenArch/releases).

The installers check for Node.js, run npm, then start ZenArch: the desktop icon, autostart at login, and the cockpit opens in your browser (`ZENARCH_NO_START=1` skips that). On Windows with no Node.js at all, the installer asks once (Y/n) and installs Node.js LTS with winget, then goes on. Otherwise, if Node.js 24 or newer is missing, they print the command to get it (`winget install OpenJS.NodeJS`, `brew install node`, nvm or fnm) and stop. Read them first: [install.sh](site/install.sh), [install.ps1](site/install.ps1).

### First run
```
zenarch demo      # fake sessions and a fake company, live; nothing here is real
zenarch doctor    # one-screen check: Node, data folder, sensors, port, UI
zenarch setup     # connect Claude Code: shows the change; add --yes to write it (backup first)
zenarch           # start ZenArch in the background and open the cockpit (http://127.0.0.1:3700)
zenarch status    # the situation report in your terminal
zenarch update      # check for a newer version (only when you run it)
```
`zenarch setup --remove --yes` takes the sensors out again. What ZenArch reads and keeps: [PRIVACY.md](PRIVACY.md).

### Open, stop, icon and autostart
- `zenarch` starts the server in the background and returns at once; no terminal has to stay open. `--no-open` skips the browser, `--verbose` prints the address, the log file and how to stop. `zenarch serve` keeps the server in the terminal instead.
- `zenarch stop` stops the background server. `zenarch restart` stops it and starts it again on the same port, with the guardian if it had one, and opens no new tab (a page that is open stays signed in).
- `zenarch tools` looks for the tools already on this PC (Claude Code, Paperclip, OpenClaw, Gemini CLI, OpenCode, Codex CLI) by a loopback address, a command on the PATH and a data folder in your home, and prints a table; `--json` prints JSON. It only reads, never runs a tool and never connects one. The **+** button on the network map (and in Connections) does the same from the cockpit: Search this computer, Add by hand, Install a tool. See [docs/tools-search.md](docs/tools-search.md).
- `zenarch repair` shows what is wrong and what ZenArch would do about it, or says "All is well." `zenarch repair --yes` runs the repair engine with its usual levels; a repair that asks for your yes is listed as "needs you" and left for the Health page. `--json` prints JSON.
- The first `zenarch` adds a ZenArch icon and turns on autostart at login. The icon opens the cockpit with no window left open. Windows: desktop and Start menu. Linux: a `.desktop` entry in the menu and on the desktop. macOS: `~/Applications/ZenArch.app`.
- `zenarch shortcut on` or `off` adds or removes the icon. `zenarch autostart off --yes` stops the start at login (`on --yes` brings it back, `status` shows it). Per user only, no admin rights.
- Server output goes to `~/.zenarch/logs/server.log`. If ZenArch does not start, the message names that file.
- Messages are short and in English. `ZENARCH_LANG=ar` shows them in Arabic.
- Tried live on Windows only. macOS and Linux are not checked live yet (P1-017, P1-018).

### Chat with Claude from the cockpit
<p align="center"><img src="docs/assets/screens/live-chat.webp" width="100%" alt="Recording of the real cockpit chat on fake demo data: a question is typed letter by letter, then the reply of a local test model streams in word by word as Markdown, with a numbered list and a bash code block with a Copy button."></p>

Type in the chat box; your own Claude Code answers there. **No terminal opens.** ZenArch runs the `claude` you installed, unmodified, in its official headless mode (`claude -p`) on your own login: no API key, no token, nothing to register (board amendment of 18/12/2026, AGENTS.md rule 4). On the connect screen, one button runs one short check and makes Claude your assistant.
- **Permissions** come as cards in the chat and in **Needs you**, with Allow and Deny; no answer in two minutes is a deny.
- **Godmode is one switch.** "Godmode: on/off" in the top bar is the chat mode Bypass permissions; turning it on asks once.
- **Long work keeps going.** A reply is cut only after about 5 minutes with no sign of life from Claude (60 minutes at most). A cut reply is kept, with **Continue**.
- **Type while it works.** A message you send during a reply waits and goes when the reply ends.

**Advanced: Claude Code channels.** Only when channels are available for your account (they are a research preview, switched off for some accounts), a session you start in a terminal can answer through a channel instead: [docs/chat.md](docs/chat.md).

Chat like a modern chat app: Markdown replies with code copy, file and image attachments, optional voice dictation (off by default, uses your browser's speech service), and open the session's folder from the chat header.

**Or chat with a free local model.** ZenArch works with Claude Code and with free local models through your own OpenAI-compatible gateway on this computer (for example FreeLLMAPI, OmniRoute, Ollama or LM Studio; none is official). The connect screen finds them by itself (nobody types an address), chooses the best one and connects it in one step; it also opens from the status pill in the top bar and from Settings. Off by default; loopback addresses only; the key stays in your ZenArch folder. Details: [docs/local-model.md](docs/local-model.md).

### Requirements
- Node.js 24 or newer.
- Windows 10 or 11, macOS, or Linux.
- A modern browser.
- Memory: the goal is under 500 MB idle; `npm run measure:memory` measured about 102 MB for the server on the demo data. The guardian, a small second process that starts the server again after a crash, comes on top: both together took about 160 MB on our Windows test PC.
- Disk: the package is about 1.3 MB (about 3.7 MB unpacked), from `npm pack` of 0.2.2, plus one dependency (zod).
- For chat: Claude Code, installed and signed in with your own login, or a local OpenAI-compatible gateway. Claude Code also shows your real sessions.
- Optional: a local agent company (Paperclip is the first adapter), for the orchestrator view.

### Uninstall
```
zenarch uninstall --yes   # autostart off, icon removed, our Claude Code hooks removed (backup first); without --yes it only shows the plan
zenarch stop
npm uninstall -g zenarch
```
Your data folder `~/.zenarch` stays until you delete it yourself.

Developers: `npm ci`, then `npm test`. `npm run zenarch -- <command>` runs the CLI from the sources.

## How it is built
<p align="center"><img src="docs/assets/diagrams/architecture.svg" alt="ZenArch architecture: you, in command, use a browser (or a paired phone, later a server); the local core on 127.0.0.1 (loader, event bus, policy engine, audit log, storage) loads plugins that connect to orchestrators, harnesses, providers and bots. Full text below." width="800"></p>

<details>
<summary>Full text: architecture, stack and the layers under ZenArch</summary>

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
- **Secrets redaction.** Secrets are redacted before anything is stored or displayed.
- **The browser is the only platform (decided 11/12/2026).** Everything you see and use runs in a web page, so ZenArch works wherever a browser works. There are no native desktop apps (no Electron, no Tauri). A small Node.js core service runs next to your agents (same code on Windows, macOS and Linux) because hooks and session files are local. A phone uses the same page, in its browser or installed as a PWA.
- **Everything is a Plugin.** The core stays tiny (plugin loader, event bus, policy engine, audit, storage). Tabs, adapters, leads and sensors are plugins. Shape ZenArch to your own philosophy with ready-made profiles, or build your own; the most requested community plugins can be adopted into the official bundle (with their authors, under MIT).
- **Local by default.** The server binds to `127.0.0.1`. Nothing is reachable from outside unless you turn it on.
- **Phone access.** The same page, opened from your phone after device pairing, in your own network. It is off until you turn it on and pair. See [docs/phone.md](docs/phone.md).
- **Server deployment (planned).** The same app can run on a server you control. Binding beyond `127.0.0.1` will require authentication.

### The layers under ZenArch, by role
ZenArch does not target one product. It talks to **roles**; any tool that fills a role can join through an adapter.

| Layer (role) | What it does | How ZenArch connects | How it reports up |
|---|---|---|---|
| Orchestrators (agent companies) | Many agents organized with tasks, roles and approvals | MCP or the orchestrator's own API | Approvals, tasks and their results |
| Harnesses (interactive agent sessions) | One agent works in a terminal or editor on your machine | The tool's official hooks, its session files, or ACP | Status events and session logs |
| Providers and gateways | Models and the routers in front of them | A CLI, ACP or an OpenAI-compatible endpoint | Usage, quota and results |
| Bots | Chat bots that act for you | The bot's own API or webhook | Messages and approvals |

Your machine (files, git, logs, schedules) joins as a sensor plugin: a watcher that spends no tokens and reports file and git events. Protocol agents (A2A) connect through whichever family fits. **Devices and places** (home, cameras, energy, network, vehicles) are the fifth family, planned for phase 9 as plugins outside the core; the design already treats them as first-class (see [docs/ENTITY-MODEL.md](docs/ENTITY-MODEL.md)).

Every new tool joins through one small adapter plugin and a minimal contract: **register, heartbeat, status, result.** Adapters, tabs and sensors are plugins with declared, enforced permissions; the policy engine and the deny list are never plugins.

**Examples (not an exhaustive list, and not endorsements).** Harnesses: Claude Code, Codex CLI, Gemini CLI, OpenCode. Orchestrators: Paperclip and similar. Providers and gateways: model routers. Bots: chat bots. Any agent that publishes an A2A AgentCard can also join. If your tool fills one of these roles, [request an adapter](.github/ISSUE_TEMPLATE/adapter_request.yml).

</details>

## Principles
1. **Above, not instead.** ZenArch reads and directs; it does not duplicate what a tool already does.
2. **The dashboard stores nothing.** It is a live view over local files, logs and git, so it can be replaced without losing data. The SQLite database is only a rebuildable index, next to an audit log of ZenArch's own actions.
3. **Native first.** Each agent is used the way its provider intends. No keys, no proxy, no token storage, no account rotation.
4. **Management by exception.** You see what needs you, not everything that happened.

<details>
<summary>All principles</summary>

5. **Scripts for numbers, AI for judgment.** Status, quotas and metrics come from scripts that spend no tokens.
6. **Build small.** A few sections first; a new one only when the previous one is used.
7. **Manual, then assisted, then automatic.** No task becomes automatic before the first two steps.
8. **The human sees everything.** No hidden orders; every action is logged.
9. **Privacy fails closed.** If the allowed path breaks, ZenArch stops and warns; it never sends data elsewhere silently. No telemetry. ZenArch updates itself only if you turn that on.
10. **No "done" without evidence.** Facts are kept apart from assumptions.
11. **Light, for everyone.** The core runs on a weak laptop. Heavy features are optional add-ons.
12. **Rolling development.** We use ZenArch while we build it; essentials before extras.
13. **The tool is yours.** Public roadmap, and contributors credited by name.

</details>

## What ZenArch builds (and what it does not)
**We build:** the unified situation-report format, small adapters that turn each tool's signals into it, the "Needs you" rules, the web dashboard (simple mode by default, advanced modes on demand), and a chief-of-staff session you can talk to.

**We do not build into the core:** task management inside companies, code editors or terminals, models, or a model gateway. Those exist; ZenArch connects to them, and plugins can bring more.

## Compare
See [docs/comparison.md](docs/comparison.md): a dated, sourced comparison with similar projects, including where they are ahead of us.

## Contribute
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

## Project
### Security
- Read [SECURITY.md](SECURITY.md). Never report a vulnerability in a public issue.
- Read [PRIVACY.md](PRIVACY.md): what ZenArch reads, writes and keeps, and what it never sends.
- Supply chain: GitHub Actions are pinned to full commit SHAs, workflows run with least-privilege permissions, and CodeQL, gitleaks and Dependabot run on the repository ([.github/workflows/](.github/workflows/)).
- Code reuse: we write our own code from ideas. Any code copied from another project is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### AI agents reading this repository
Start with [llms.txt](llms.txt), then [AGENTS.md](AGENTS.md) and [docs/ENTITY-MODEL.md](docs/ENTITY-MODEL.md).

### Languages
English and Arabic ([README in Arabic](README.ar.md), a summary of this page). Other languages are welcome when a team of native speakers joins to build and keep them up to date.

## Core team
- **Founder and maintainer:** 🇩🇿 [@reztahardz](https://github.com/reztahardz)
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
Community edition: [MIT](LICENSE). Copyright (c) 2026 REZGUI. **The core is MIT and free, forever.** Third-party code, if any: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
