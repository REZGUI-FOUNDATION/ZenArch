# What was really tried

<!-- Made by scripts/verified.mjs from docs/verified.json. Do not edit by hand: change the json and run `node scripts/verified.mjs`. -->

Passing tests are not the same as a person using a feature on a real setup. Each feature below has one state:

- **built**: the code exists; no test names it yet.
- **tested**: automated tests pass (the files are named); nobody has recorded a real try.
- **tried live**: a person tried it on a real setup. It always has a date and a piece of evidence, a link or a file of this repository. Without both it is not marked tried live.

34 features: 4 tried live, 30 tested, 0 built. A part not in this list has not been looked at yet.

| Feature | State | Date | Evidence | Tests | Note |
| --- | --- | --- | --- | --- | --- |
| Connect screen: the first thing a new user sees | tested |  |  | `ui-connect-screen.test.ts`, `connect-route.test.ts`, `connect-claude.test.ts`, `connect-claude-undo.test.ts` |  |
| From a fresh data home to a first reply | tested |  |  | `fresh-first-reply.test.ts`, `acceptance-chat.test.ts` |  |
| Automatic model choice for the chat | tested |  |  | `model-choice.test.ts`, `models.test.ts` |  |
| Gateway discovery and watch (local model gateways) | tested |  |  | `gateway-discovery.test.ts`, `gateway-watch.test.ts`, `gateways-route.test.ts` |  |
| Chat with a local OpenAI-compatible model | tested |  |  | `local-model.test.ts`, `local-model-server.test.ts`, `acceptance-local-model.test.ts` |  |
| Assistant chat with its handbook and tools | tested |  |  | `handbook.test.ts`, `assistant-tools.test.ts`, `assistant-prompt.test.ts`, `assistant-exam.test.ts`, `assistant-connect.test.ts`, `ui-assistant.test.ts` |  |
| The ZenArch skill for Claude Code and other agents | tested |  |  | `assistant-skill.test.ts` |  |
| Tool discovery and the + button | tested |  |  | `tool-discovery.test.ts`, `tools-route.test.ts`, `ui-tools.test.ts` |  |
| Fault codes and the problem notice | tested |  |  | `problems.test.ts`, `problem-log.test.ts`, `problems-doc.test.ts`, `cli-codes.test.ts`, `ui-problems.test.ts`, `health-notices.test.ts` |  |
| Restart and repair from the page and the terminal | tested |  |  | `cli-restart-repair.test.ts`, `repair-engine.test.ts`, `repair-health-route.test.ts`, `repair-levels.test.ts` |  |
| Self-repair, learning which repairs work, and sharing one | tested |  |  | `repair-learning.test.ts`, `share-repairs.test.ts`, `shared-repairs.test.ts`, `repair-documents.test.ts` |  |
| Claude Code observation hooks and setup | tested |  |  | `observe.test.ts`, `claude-code-setup.test.ts`, `hook-route.test.ts`, `setup-decision-hook.test.ts` |  |
| A permission request shows as a card, and Allow or Deny answers the agent | tried live | 2026-12-16 | [docs/decisions.md](../docs/decisions.md) | `decisions-e2e.test.ts`, `decisions.test.ts`, `decisions-answer.test.ts` | One interactive Claude Code 2.1.346 session on Windows 11, throwaway data home (section: Checked in a live session). macOS and Linux not tried. |
| Chat from the cockpit with a Claude Code session (channel plugin) | tried live | 2026-12-14 | [docs/chat.md](../docs/chat.md) | `channel.test.ts`, `chat.test.ts`, `claude-code-channel-plugin.test.ts`, `channel-reply.test.ts` | Windows 11 with Claude Code 2.1.346. macOS and Linux not tried; managed settings on another machine not tried. |
| Chat from the cockpit with Claude Code headless (no terminal), with the send queue and New chat | tried live | 2026-12-19 | [docs/chat.md](../docs/chat.md) | `claude-headless.test.ts`, `claude-chat-route.test.ts`, `ui-claude-headless.test.ts`, `ui-send-queue.test.ts` | Windows 11, the installed 0.2.2 build: two messages in a row (the second waited, then both got replies in order); New chat opened no terminal. A reply cut by silence and the permission card were not tried live that day. |
| Policy hook refuses a denied action in normal mode | tried live | 2026-12-16 | [docs/roadmap/phase-2.md](../docs/roadmap/phase-2.md) | `policy-hook.test.ts`, `policy-engine.test.ts`, `deny-list.test.ts`, `setup-policy.test.ts` | Task P2-117, first part only (a refusal in normal mode). |
| Policy: ask in normal mode, godmode, and the time the hook adds | tested |  |  | `policy-hook.test.ts`, `godmode-switch.test.ts`, `policy-autonomy.test.ts` | Left from P2-117: not yet tried in a live session. |
| Hash-chained audit log | tested |  |  | `audit.test.ts`, `audit-tamper.test.ts`, `audit-segment.test.ts` |  |
| Guardian rules and its page | tested |  |  | `guardian.test.ts`, `guardian-rules.test.ts`, `ui-guardian.test.ts` |  |
| Emergency stop, safe mode and the stop command | tested |  |  | `halt.test.ts`, `halt-cli.test.ts`, `halt-speed.test.ts`, `safe-mode.test.ts` |  |
| Network map on the home page | tested |  |  | `ui-map.test.ts`, `ui-tree.test.ts` |  |
| Tasks board and a multi-step task with a fake agent | tested |  |  | `tasks.test.ts`, `tasks-route.test.ts`, `acceptance-multistep.test.ts`, `ui-tasks.test.ts` |  |
| Delegation to a lead session and its report | tested |  |  | `delegate.test.ts`, `handoff.test.ts`, `lead-route.test.ts`, `leads.test.ts` |  |
| Agent register and the Agents tab | tested |  |  | `register.test.ts`, `agents-route.test.ts`, `ui-register.test.ts` |  |
| Backup and restore of the data home | tested |  |  | `backup.test.ts`, `backup-cli.test.ts`, `restore.test.ts` |  |
| Budgets and the stop at the limit | tested |  |  | `budgets.test.ts`, `budget-stop.test.ts`, `budgets-route.test.ts` |  |
| Phone: pairing, the second listener, answers from the phone | tested |  |  | `phone.test.ts`, `phone-listener.test.ts`, `phone-tls.test.ts`, `pair-route.test.ts`, `phone-decision.test.ts` | Not tried on a physical phone (PRIVACY.md, Not tried live). |
| Telegram channel: decisions and messages | tested |  |  | `telegram-plugin.test.ts`, `channel-decision.test.ts`, `channel-inbox.test.ts` | Only a fake Bot API; no real bot tried. |
| Desktop icon, autostart at login, one-click open | tested |  |  | `shortcut.test.ts`, `autostart.test.ts`, `background.test.ts` | The changelog and README say it was tried by hand on Windows, but no date or link is recorded, so it is not marked live. macOS and Linux not tried. |
| Plugins in their own process under the permission model | tested |  |  | `plugin-isolated.test.ts`, `plugin-isolation.test.ts`, `plugin-lock.test.ts`, `plugin-supervisor.test.ts` |  |
| Update check and auto update | tested |  |  | `update.test.ts`, `update-route.test.ts`, `ui-update.test.ts` |  |
| ZenArch leads a goal through a plan board | tested |  |  | `plan-e2e.test.ts`, `plan-route.test.ts`, `operation-runner.test.ts`, `ui-plan-board.test.ts` |  |
| Protection level, unknown state, reliability and adapter levels | tested |  |  | `protection.test.ts`, `reliability.test.ts`, `metrics.test.ts` |  |
| Replay timeline of a session or task | tested |  |  | `timeline.test.ts` |  |

See also [PRIVACY.md](../PRIVACY.md) ("Not tried live") and the [changelog](../CHANGELOG.md). The edit is in `docs/verified.json`; `npm test` fails when this page is not what it makes.
