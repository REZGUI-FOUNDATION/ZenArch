---
title: ZenArch roadmap
lastUpdated: 2026-12-11
currentVersion: none released yet
---
# ZenArch roadmap

> **Approved by the maintainers (11/12/2026).** Rebuilt on the foundations study. Phase 1 starts after the UI design discussion.

**Versions, not dates.** A phase ships when its measured exit condition is met, and it is used for at least a week before the next one starts. This file is updated with every release.

**The core is MIT and free, forever.** Paid offers, if any ever exist, will be optional services or add-ons around the core, never a locked core.

Legend: ✅ done · ▶️ next · ⏳ later · 💭 under consideration

```
 0 proofs ─► 1 picture ─► 2 decisions ─► 3 orders ─► 4 hardening ─► 5 wider ══► 1.0 ─► 6 field ─► 7 chain ─► 8 HQ & marketplace ─► 9 life ─► 10 scale
    ✅           ▶️            ⏳             ⏳            ⏳              ⏳                ⏳          ⏳             ⏳                 💭         💭
```

## What ZenArch is built on
- **A harness, not a model.** One human above every agent, model and orchestrator, through one local web dashboard on `127.0.0.1:3700`.
- **Native first.** Interactive agent sessions run in their own native tools. No headless print mode, no agent SDK, no API keys for the lead session, no credential reading.
- **Light.** The reference machine is a dual-core laptop with 8 GB of RAM. Core: Node + TypeScript, built-in `node:sqlite` index, append-only JSONL. Measured on that machine: hook median about 0.1 s, idle core about 60 MB.
- **The browser is the only platform.** No desktop app. The phone uses the same web UI later.
- **Everything is a plugin.** The core knows five things: the plugin loader, the event bus, the policy engine with its fixed deny list, the audit log, and storage. Every adapter, sensor and tab is a plugin, and the policy engine is the only part that cannot be replaced.
- **Governance is the point.** Decisions, escalation, permission modes, audit and secret redaction are where existing dashboards are thinnest; ZenArch starts there.

## Version 1 = phases 1 to 5
Sizes are first estimates in small reviewed pull requests (each file at most 800 lines) and lines of TypeScript with tests. They will be recalibrated after phase 1.

| Phase | Name | Focus | Plugins and tabs | Size (estimate) | Measured exit condition | State |
|---|---|---|---|---|---|---|
| 0 | Reconnaissance | Survey and proofs | Native session engine, hooks, stack footprint on a weak PC | — | Proofs work | ✅ |
| 1 | Operations picture | See all your work from one screen. **Read-only.** | Core (5 parts); hook sensors with secret redaction; status-line quota reader; adapters for one interactive agent tool and one agent company (read); tabs: Command, Sessions, Agents, Cost & quota, Security & audit (viewer), Settings (Arabic + RTL); read-only CLI and MCP server | Large: 18-22 PRs, 7-9k lines | Used for 7 days in a row; observation hook median under 150 ms and never blocks; idle core under 80 MB; zero secrets in the event log on the test fixtures; CI green on Windows, macOS and Linux; dogfooding: ZenArch's own development sessions are watched from the screen during that week, and every friction is filed as an issue | ▶️ |
| 2 | Decision room | Every decision through one card | Decision hook (permission requests only, fails open to the native prompt); full policy engine with `normal` and `godmode` modes and the fixed deny list; Needs-you tab; emergency stop; the lead session woken with a ready brief; situation report; simple Daily Review | Medium: 12-15 PRs | 100% of permission requests in watched sessions go through Needs-you for a week; every deny-list case refused in both modes; emergency stop under one second; a written and tested rule for when a lead session is replaced by a fresh one as its context grows, with the core writing the hand-over brief between them | ⏳ |
| 3 | Orders and tasks | Goal in plain words → brief → delegated lead → called only for exceptions | Tasks tab (Kanban, recurring tasks with a calendar); agent register, heartbeat and queue; one-level delegation that returns a summary plus a Markdown report; chat with a live session and "open in terminal"; CLI and MCP actions through the policy engine | Medium-large: 14-18 PRs | 5 real tasks go from goal to report without opening any other tool; a recurring task runs 7 days unattended; a "done" card is refused without concrete evidence (a diff, a test result or the changed file paths), and the agent's claim is shown apart from the proven result; a default cap on concurrent delegated leads that fits a dual-core 8 GB laptop [TO VERIFY] by measurement, adjustable in Settings, with the extra work queued | ⏳ |
| 4 | Hardening | No critical finding; plugins isolated | Third-party plugins in a separate process under Node's permission model; security and license check, sha256 manifest, pinned versions, one-command rollback; hash-chained audit with verification; sensitivity levels enforced before any send; per-agent autonomy ladder; budgets; post-write secret check; backup, restore and "forget this" | Medium: 12-15 PRs | Security review with no critical or high finding; an undeclared write by a plugin is refused in a test; a tampered audit line is detected; autonomy is set per agent, project and kind of action (editing project files allowed, changing security or publishing settings needs approval), never one global switch, and the system never grants itself a permission; force-stopping ZenArch mid-work does not stop an interactive agent session or an agent company (test) | ⏳ |
| 5 | Wider command | Four agents from one screen | A second orchestrator adapter; a generic ACP adapter for more interactive agent CLIs; stdio, HTTP and REST bridges; connection screen and `/connect` gateway with heartbeats; cost per agent; English docs and `llms.txt`; install in two commands | Large: 15-18 PRs | Four agents run from the same screen for a week; two-command install passes on clean Windows, macOS and Linux in CI; an adapter template with sample events and their tests lets a developer add a tool in under an hour [TO VERIFY] by a volunteer trial | ⏳ |
| **1.0** | 1-5 | First stable release | — | — | All exit conditions above still pass | ⏳ |

## After 1.0
| Phase | Name | Focus | Exit condition | State |
|---|---|---|---|---|
| 6 | Field communications | Same web UI on the phone (installable PWA, push), through the agent tool's native remote control or a private network the user chooses; first chat channel (Telegram) and a bots lead; webhooks; one inbox for all channels | A full working day decided from the phone | ⏳ |
| 7 | Chain of command and orchestra | Multi-level delegation; teams with a lead; independent review gate and evidence receipts before "done"; model-free evals; Models tab with an orchestra lead over model gateways | A task goes down three levels and comes back with a correct report | ⏳ |
| 8 | Headquarters and marketplace | Second Brain (Obsidian-compatible Markdown memory, graph, sources on every fact, self-learning with one-click undo); Radar for new tools; open plugin registry and adoption path; ready-made profiles; plugin SDK; domain packs; advanced modes | A user shapes ZenArch with a profile and a community plugin, without a developer | ⏳ |
| 9 | Life and business | Life dashboard (mail, calendar, reminders, local only); voice (local first); camera on explicit request; browser and computer control through the connected model's native tools, under the policy engine | Maintainers' decision | 💭 |
| 10 | Scale | End-to-end encrypted sync between one user's devices; single-file binary; enterprise edition (the core stays MIT) | Maintainers' decision | 💭 |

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

## For contributors
Where each kind of help goes, by version:

| You want to... | Today (before 0.1) | From 0.1 | From 1.0 |
|---|---|---|---|
| Fix something in 10 minutes | Fix a fact in [docs/comparison.md](docs/comparison.md) ([recipe](CONTRIBUTING.md#fix-something-in-10-minutes)) | Add a tool to the adapter catalog | Same |
| Report a bug | Not needed yet (no code) | [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml) | Same |
| Propose a feature or an idea | [Feature request](.github/ISSUE_TEMPLATE/feature_request.yml), and say which phase it belongs to | Same | Same |
| Get your tool supported | [Adapter request](.github/ISSUE_TEMPLATE/adapter_request.yml) (collected now) | Write the adapter yourself, following the contract | Same, plus the plugin registry (phase 8) |
| Build a plugin | Wait for the contract (phase 1) | Build against the contract; third-party plugins run isolated from phase 4 | Publish it in the registry (phase 8) |
| Start small | Issues labelled `good first issue` | Same | Same |

Pull requests target `main`. Releases are tags on `main`; there are no release branches.

Later ideas (beyond 1.0) are published here as they are sorted, so that volunteers can pick them up.
