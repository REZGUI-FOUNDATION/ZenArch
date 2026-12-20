---
title: ZenArch roadmap
lastUpdated: 2026-12-19
currentVersion: 0.2.2 (public preview, published on npm 19/12/2026)
---
# ZenArch roadmap

## At a glance

| | |
|---|---|
| **Where we are** | 0.2.2, a public preview on npm. Phase 0 is done. Phases 1 to 6 are built and tested on Windows, macOS and Linux, and wait for weeks of real use. |
| **What is next** | 1.0, when phases 1 to 5 have been used and checked and all their exit conditions still pass. |
| **In progress, not done** | Phases 7 to 10. One milestone is complete and wired: M7-F, ZenArch plans and leads. |
| **Where help is most wanted** | Use it for real and [tell us what breaks](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new/choose), above all what was not tried live yet (a physical phone, a real Telegram bot). Then adapters, tests and Windows fixes. |
| **Take a task** | `node scripts/tasks.mjs next`, the [task board](tasks/README.md), [good first issues](https://github.com/REZGUI-FOUNDATION/ZenArch/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). AI agents: [AGENTS.md](AGENTS.md) first. |
| **See it as a timeline** | [The roadmap page](https://rezgui-foundation.github.io/ZenArch/roadmap.html): what you can try today and where you can help, phase by phase. |

> **Approved by the maintainers (11/12/2026), extended 13/12/2026** with the second ChatGPT and Gemini consultation (items marked *(13/12)*). Phase 1 shipped as 0.1.0. **Phases 2 to 6 are built too, and shipped together as the 0.2.0 public preview.** Their exit conditions ask for days and weeks of real use, so none of them is called done yet. Phases 7 to 10 are in progress, not done: one milestone is complete and wired (M7-F, ZenArch plans and leads, see [docs/plans.md](docs/plans.md)); the other milestones have tasks done, mostly pure modules in `src/core/` (sync merge and pack, humans and multi-approval, devices and places, life sources, node forward) that are tested but not yet wired into the server or CLI. No exit condition of phases 7 to 10 has begun, and 1.0 still waits on phases 1 to 5. The counts per phase and milestone: `node scripts/tasks.mjs stats` and `node scripts/tasks.mjs milestones`.

<p align="center"><img src="docs/assets/diagrams/growing.svg" width="100%" alt="The ZenArch path: phases 0 to 6 are built, 1.0 comes when phases 1 to 5 have been used and checked, then chains of agents, the marketplace, then life, home, devices and scale, and beyond that one gateway between people and every machine."></p>

**Three levels.** This file holds the phases. The [detailed roadmap](docs/roadmap/README.md) splits each phase into milestones with their status, and the [task board](tasks/README.md) splits milestones into one-PR tasks.

**Versions, not dates.** A phase ships when its measured exit condition is met, and it is used for at least a week before it is called done. This file is updated with every release.

**The core is MIT and free, forever.** Paid offers, if any ever exist, will be optional services or add-ons around the core, never a locked core.

Legend: ✅ done · 🧪 built, in preview, waiting for real use · 🚧 in progress, not done · ⏳ later · 💭 under consideration

```
 0 proofs ─► 1 picture ─► 2 decisions ─► 3 orders ─► 4 hardening ─► 5 wider ══► 1.0 ─► 6 field ─► 7 chain ─► 8 HQ & marketplace ─► 9 life ─► 10 scale
    ✅           🧪            🧪             🧪            🧪              🧪                🧪          ⏳             ⏳                 ⏳         💭
```

## What ZenArch is built on
- **The human gateway to everything.** One human above every agent, model and orchestrator today, and above devices and places later, through one local web dashboard on `127.0.0.1:3700`.
- **A harness, not a model.** ZenArch connects and governs; it never thinks in place of the tools it watches.
- **Events never act** *(13/12)*. Facts flow up on the event bus; actions flow down only through the policy engine, each with its source and its risk level. See [docs/ENTITY-MODEL.md](docs/ENTITY-MODEL.md).
- **Native first.** Interactive agent sessions run in their own native tools. No headless print mode, no agent SDK, no API keys for the lead session, no credential reading.
- **Light.** The reference machine is a dual-core laptop with 8 GB of RAM. Core: Node + TypeScript, built-in `node:sqlite` index, append-only JSONL. Measured on that machine: hook median about 0.1 s. Memory has two different figures, from two different measurements: an early idle-core reading of about 60 MB, and `npm run measure:memory` at about 102 MB RSS for the whole server process on demo data (the guardian process comes on top; README, Requirements). The 102 MB script figure is the one anyone can regenerate; the goal is under 500 MB idle.
- **The browser is the only platform.** No desktop app. The phone uses the same web UI.
- **Everything is a plugin.** The core knows five things: the plugin loader, the event bus, the policy engine with its fixed deny list, the audit log, and storage. Every adapter, sensor and tab is a plugin, and the policy engine is the only part that cannot be replaced.
- **Governance is the point.** Decisions, escalation, permission modes, audit and secret redaction are where existing dashboards are thinnest; ZenArch starts there.

## Version 1 = phases 1 to 5
Sizes are first estimates in small reviewed pull requests (each file at most 800 lines) and lines of TypeScript with tests. They will be recalibrated with 0.2.

| Phase | Name | Focus | Plugins and tabs | Size (estimate) | Measured exit condition | State |
|---|---|---|---|---|---|---|
| 0 | Reconnaissance | Survey and proofs | Native session engine, hooks, stack footprint on a weak PC | — | Proofs work | ✅ |
| 1 | Operations picture | See all your work from one screen. **Read-only.** | Core (5 parts); hook sensors with secret redaction; status-line quota reader; adapters for one interactive agent tool and one agent company (read); tabs: Command, Sessions, Agents, Cost & quota, Security & audit (viewer), Settings (Arabic + RTL); read-only CLI and MCP server; *(13/12)* the entity model and the two buses in the contract, an honest compatibility matrix in each adapter manifest, plain words in simple mode, a seed of resource links (projects); *(14/12)* the network map on the home page: ZenArch in the centre, every connected tool a node linked only to it, live links, tools not installed yet shown faint with the phase that brings them | Large: 18-22 PRs, 7-9k lines | Used for 7 days in a row; observation hook median under 150 ms and never blocks; idle core under 500 MB (board decision 18/12/2026; was 200 MB from 13/12/2026, 80 MB before); zero secrets in the event log on the test fixtures; CI green on Windows, macOS and Linux; dogfooding: ZenArch's own development sessions are watched from the screen during that week, and every friction is filed as an issue | 🧪 |
| 2 | Decision room | Every decision through one card | Part 2.1 cockpit chat with a live session through Claude Code channels ✅ ([#115](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/115), guide: [docs/chat.md](docs/chat.md)); decision hook (permission requests only, fails open to the native prompt); full policy engine with `normal` and `godmode` modes and the fixed deny list; Needs-you tab; emergency stop; the lead session woken with a ready brief; situation report; simple Daily Review; *(13/12)* risk per action (L0-L4 classification), the card shows the effect and the source of each command, an attention manager (five levels, quiet hours, "why now?" on every alert) | Medium: 12-15 PRs | 100% of permission requests in watched sessions go through Needs-you for a week; every deny-list case refused in both modes; emergency stop under one second; a written and tested rule for when a lead session is replaced by a fresh one as its context grows, with the core writing the hand-over brief between them | 🧪 |
| 3 | Orders and tasks | Goal in plain words → brief → delegated lead → called only for exceptions | Tasks tab (Kanban, recurring tasks with a calendar); agent register, heartbeat and queue; one-level delegation that returns a summary plus a Markdown report; chat with a live session and "open in terminal"; CLI and MCP actions through the policy engine; *(13/12)* resource locks (no two agents on one file), the human as an executor inside a task, control state kept apart from the rebuildable index, receipts with effect and undo; *(14/12)* the lead rewrites each order for its target and attaches the skills it needs, in a format that target accepts | Medium-large: 14-18 PRs | 5 real tasks go from goal to report without opening any other tool; a recurring task runs 7 days unattended; a "done" card is refused without concrete evidence (a diff, a test result or the changed file paths), and the agent's claim is shown apart from the proven result; a default cap on concurrent delegated leads that fits a dual-core 8 GB laptop [TO VERIFY] by measurement, adjustable in Settings, with the extra work queued | 🧪 |
| 4 | Hardening | No critical finding; plugins isolated | Third-party plugins in a separate process under Node's permission model; security and license check, sha256 manifest, pinned versions, one-command rollback; hash-chained audit with verification; sensitivity levels enforced before any send; per-agent autonomy ladder; budgets; post-write secret check; backup, restore and "forget this"; *(13/12)* the full L0-L4 ladder, chaos and recovery tests (network cut mid-task, killed session, corrupt index); *(14/12)* everything goes through ZenArch, enforced: a plugin never calls another plugin; every cross-plugin request passes the bus, the policy engine and the audit log | Medium: 12-15 PRs | Security review with no critical or high finding; an undeclared write by a plugin is refused in a test; a tampered audit line is detected; autonomy is set per agent, project and kind of action (editing project files allowed, changing security or publishing settings needs approval), never one global switch, and the system never grants itself a permission; force-stopping ZenArch mid-work does not stop an interactive agent session or an agent company (test) | 🧪 |
| 5 | Wider command | Four agents from one screen | A second orchestrator adapter; a generic ACP adapter for more interactive agent CLIs; stdio, HTTP and REST bridges; connection screen and `/connect` gateway with heartbeats; cost per agent; English docs and `llms.txt`; install in two commands; *(13/12)* the ZenArch acceptance suite (multi-step task, resume after a cut, two agents on one file refused, unauthorised command refused, injection detected); *(14/12)* the install wizard: pick a tool, answer its questions (which agent, which sign-in, which permissions), ZenArch installs, sets up and tests it, and says "ready" only when the tests pass; each tool is a recipe inside a plugin, with rollback; *(18/12)* the shared agents repo: cloud agents, mission kanbans and `needs-board` Issues of a private Git repo in the same cockpit, with acts through the human's own `gh` ([docs/agents-repo.md](docs/agents-repo.md)) | Large: 15-18 PRs | Four agents run from the same screen for a week; two-command install passes on clean Windows, macOS and Linux in CI; an adapter template with sample events and their tests lets a developer add a tool in under an hour [TO VERIFY] by a volunteer trial | 🧪 |
| **1.0** | 1-5 | First stable release | — | — | All exit conditions above still pass | ⏳ |

## After 1.0
| Phase | Name | Focus | Exit condition | State |
|---|---|---|---|---|
| 6 | Field communications | Same web UI on the phone (installable PWA, push), through the agent tool's native remote control or a private network the user chooses; first chat channel (Telegram) and a bots lead; webhooks; one inbox for all channels; *(13/12)* a bots registry with one profile format, the attention manager on the phone, universal capture (photo, link, voice, screenshot sorted into the right project) | A full working day decided from the phone | 🧪 |
| 7 | Chain of command and orchestra | Multi-level delegation; teams with a lead; independent review gate and evidence receipts before "done"; model-free evals; Models tab with an orchestra lead over model gateways; *(13/12)* linked operations with checkpoints and compensation (saga), a context bridge between models and sessions | A task goes down three levels and comes back with a correct report | 🚧 |
| 8 | Headquarters and marketplace | Second Brain (Obsidian-compatible Markdown memory, graph, sources on every fact, self-learning with one-click undo); Radar for new tools; open plugin registry and adoption path; ready-made profiles; plugin SDK; domain packs; advanced modes; *(13/12)* the registry sorted by four sectors (intelligence, digital, infrastructure and data, physical), a slot for generated UI cards, an onboarding wizard, the resource graph drawn with the Second Brain | A user shapes ZenArch with a profile and a community plugin, without a developer | 🚧 |
| 9 | Life, business and the physical world | Life dashboard (mail, calendar, reminders, local only); voice (local first); camera on explicit request; browser and computer control through the connected model's native tools, under the policy engine; *(13/12)* **devices and places**, a plugin family outside the core: home (for example Home Assistant, MQTT, Matter), cameras, energy, network; observe first, then limited actions at risk level L3 with your approval; vehicles and machines read-only first; safety-critical control stays with local safety controllers; a digital twin before any high-effect control; desired versus actual state | Observe a home for a week from ZenArch, then one approved action end to end. *(18/12)* Five parts, each with its own permission model and exit test: personal services, browser and computer, home, infrastructure and network, physical devices ([phase-9.md](docs/roadmap/phase-9.md)) | 🚧 |
| 10 | Scale | End-to-end encrypted sync between one user's devices; single-file binary; enterprise edition (the core stays MIT); *(13/12)* many humans with roles and multi-approval, an identity and connection manager (never a password vault), edge nodes with the control plane apart from the data plane | Maintainers' decision | 🚧 |

## The horizon (beyond phase 10) *(13/12)*
The phases do not change; this is where they lead.
1. **Unify:** every AI tool in one place (version 1.0).
2. **Intelligence:** ZenArch learns what needs you, and when (phases 6 to 8).
3. **Universal gateway:** digital services, devices and places join as plugins (phases 9 and 10).
4. **A human-machine operating layer:** you do not learn each machine; each machine reports to you.

**North-star measure:** how many real tasks a non-technical person completes from ZenArch without opening another tool.

## Core rules, open plugins *(13/12)*
The core and the official plugins keep the hard rules: native, no keys, no telemetry, the policy engine and the deny list. Everything else is open. Users can add, through community plugins, what the core will never ship. These plugins can be built today against the contract and listed in the registry from phase 8. They run isolated (phase 4), declare their permissions, and send every action through the policy engine. The deny list (level L4) binds them too.

| Idea the core never ships | As a plugin |
|---|---|
| A local model (for example through Ollama or WebGPU), when the user has a strong PC | A provider plugin; never the lead by default, never a silent fallback |
| Running models through their APIs, an agent SDK runtime or a model gateway, with the user's own keys | A provider plugin, labelled "needs your API key"; keys stay in the OS store, never in ZenArch |
| Trading tools and market bots | A bot plugin; every order is level L3 or above and waits for your approval |
| Vehicles, drones, locks | A device plugin (phase 9 family); read first; actions at L3 with approval; safety-critical control stays in the device |
| An intent router that turns plain words into actions | A lead or automation plugin; the core itself never thinks |
| A universal MCP client for many tools | A bridge plugin (with the stdio, HTTP and REST bridges of phase 5) |
| Snapshots and undo | The native undo of each tool (git, checkpoints) shown in receipts; a plugin may add more, honestly labelled |
| Adapters sorted as cognitive, execution and actuators | Registry categories in phase 8; the contract stays register, heartbeat, status, result |

## Growth and discovery *(13/12)*
A parallel track, not a phase: an honest [`llms.txt`](llms.txt), a homepage that search engines and AI assistants can read, dated use-case and comparison pages, and a monthly check of what AI assistants say about ZenArch. 0.1.0 is a public preview; the wider public launch waits for 1.0. Install channels: npm and the one-line installers since 0.1.0; Homebrew, Scoop and winget packages are planned. Issues ready for AI agents carry seven fields (problem, expected result, files, what not to touch, acceptance, test commands, security limits). `GOVERNANCE.md` and decision records come after 1.0 or with the first outside maintainer.

## Plugin adoption path (phase 8, prepared from phase 1)
The plugin contract is designed in phase 1 and versioned semantically, with notice before any breaking change. Isolation and vetting arrive in phase 4. From phase 8, a plugin moves along this path:
1. **Community:** anyone publishes it in the open registry.
2. **Checked:** automatic and manual security and license check; "checked" badge.
3. **Recommended:** popular by voluntary signals only (installs from the registry, stars, ratings, roadmap requests). No hidden telemetry.
4. **Official:** adopted by the project with its author's consent, under a compatible license (MIT), maintained together, author credited.

## Feature parity
ZenArch aims to cover at least the core features of the two dashboards that inspired it (a task board, live sessions, approvals, memory browser, skills hub, MCP server, audit trail, cost and quota, notifications, daily report, i18n with Arabic, CLI and API, and more), rewritten in our own code and run natively. About 20 of them land in 1.0; the rest (memory browser and graph, review gate, phone, webhooks, chat channel, model picker, voice) land in phases 6 to 9. **Goal for 2.0:** go beyond most of their features. We follow their public roadmaps and place each new feature of theirs on one of our phases.

## Rules we follow
1. The screen shows a number only if it changes a decision today, and every cell is honest: value, zero, "not recorded" with the reason, or inferred.
2. Every security claim is tied to a test.
3. A feature that does not work on Windows does not enter 1.0.
4. Surface budget: at most 4-5 visible sections in simple mode; every tab can be turned off.
5. Simple mode is always the default; advanced modes are one click away.
6. Rejected ideas are kept with their reason, never deleted.
7. Only numbers a script can regenerate are published. No telemetry, no auto-update.
8. **Replaceable parts.** Replacing any component (an agent company, the model behind the lead, an adapter) loses no organisational memory, decisions, logs, agent identities or task links, and needs no rebuild of the screen. Identity and history belong to the core, not to the adapter.
9. **We never take others down.** A failing adapter does not bring down the core, and a failing ZenArch does not stop the agent tools it watches (tested in phase 4).
10. **Plugins only as far as needed.** The core builds a small loader and a published contract only. Isolation and a full versioned plugin SDK come after the first adapters work (phases 4 and 5); the plugin API is drawn from real adapters, not invented before them.
11. **Events never act** *(13/12)*. Only the policy engine turns a request into a command.
12. **Nothing hidden** *(13/12)*. Every idea we plan is on this map, so that nobody has to start over elsewhere: build it here, as a plugin, credited by name.

## For contributors

Every task of every phase, with its status (done, doing, ready, design, blocked, waiting for the maintainers), is on the public [task board](tasks/README.md); the milestones above them are in the [detailed roadmap](docs/roadmap/README.md). Take the next one with `node scripts/tasks.mjs next`.

Where each kind of help goes, by version:

| You want to... | Before 0.1 | Today (0.1.x) | From 1.0 |
|---|---|---|---|
| Fix something in 10 minutes | Fix a fact in [docs/comparison.md](docs/comparison.md) ([recipe](CONTRIBUTING.md#fix-something-in-10-minutes)) | Add a tool to the adapter catalog | Same |
| Report a bug | [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml) for the core, sensors and adapter that exist | [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml) | Same |
| Propose a feature or an idea | [Feature request](.github/ISSUE_TEMPLATE/feature_request.yml), and say which phase it belongs to | Same | Same |
| Get your tool supported | [Adapter request](.github/ISSUE_TEMPLATE/adapter_request.yml) (collected) | Write the adapter yourself, following the contract | Same, plus the plugin registry (phase 8) |
| Build a plugin | Wait for the contract (phase 1) | Build against the contract; third-party plugins run isolated from phase 4 | Publish it in the registry (phase 8) |
| Start small | Issues labelled `good first issue` | Same | Same |

Pull requests target `main`. Releases are tags on `main`; there are no release branches.

Later ideas (beyond 1.0) are published here as they are sorted, so that volunteers can pick them up.
