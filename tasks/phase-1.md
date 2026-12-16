# Phase 1: Operations picture (0.1.0 public preview)

Phase 1 (parts 1.1 to 1.10) is built. This file holds the 0.1.0 release steps and what the board's test found. Rules and columns: [README.md](README.md).

## Release 0.1.0 ([#111](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/111))

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-001 | Board test of the 0.1.0 package on Windows | test | ✅ done | board | - | #111 |
| P1-002 | Final yes from the board to publish 0.1.0 (given 15/12/2026, answer 6a; released without P1-066 and P1-020, answers 1b and 2c) | design | ✅ done | board | P1-015, P1-019, P1-045, P1-046, P1-047, P1-060, P1-061, P1-062, P1-063, P1-065, P1-067, P1-068 | #111 |
| P1-003 | Tag v0.1.0 and publish the GitHub pre-release (15/12/2026) | chore | ✅ done | board | P1-002 | #111 |
| P1-004 | Seven days of real use (phase 1 exit condition), frictions filed as issues | test | 🙋 board | board | P1-003 | ROADMAP.md |
| P1-081 | The "Needs you" tile showed 0 while a company approval waited (the header said 1): the tile counted only rows; header, tile and the Needs you panel now share one count | bug | ✅ done | any | - | - |
| P1-082 | Timing test "a hanging user command is stopped by the timeout" (statusline) took 8025 ms against its 8000 ms limit once on a busy dual-core Windows PC; passes alone in about 3 s. Measure the margin and make the limit fit a slow machine | test | ✅ done | any | - | - |

## One-click open ([#169](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/169))

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-010 | `zenarch` starts in the background, `zenarch stop`, logs | feat | ✅ done | any | - | #170 |
| P1-011 | Short one-line messages, English by default, `ZENARCH_LANG=ar` | feat | ✅ done | any | - | #171, #173 |
| P1-012 | Desktop and Start menu icon, `zenarch shortcut on/off` | feat | ✅ done | any | - | #172 |
| P1-013 | Autostart at login on by default, no console window on Windows | feat | ✅ done | any | - | #174 |
| P1-014 | A failed start from the icon shows the reason in the browser | bug | ✅ done | any | - | #175 |
| P1-015 | Docs for the one-click open (README, README.ar, docs) | docs | ✅ done | any | P1-012 | #181 |
| P1-016 | macOS: brand icon for ZenArch.app (.icns) | feat | ✅ done | any | P1-012 | #182 |
| P1-017 | Live check of the Linux .desktop icon and autostart | test | 🟢 ready | day | P1-012 | #172 |
| P1-018 | Live check of the macOS app and autostart | test | 🟢 ready | day | P1-016 | #172 |
| P1-019 | The icon start shows a taskbar button for about a second: hide it fully on Windows | bug | ✅ done | day | P1-012 | #172 |
| P1-020 | Live check after a real Windows login: the cockpit answers, no window (board 15/12/2026: 0.1.0 released without it) | test | 🙋 board | board | P1-013 | #174 |
| P1-080 | Autostart at login shows a cmd window and a minimized node button for about a second on Windows (`start /min` in ZenArch.cmd, seen by a window check on 14/12/2026); start it through wscript.exe and the icon launcher like P1-019 | bug | ✅ done | any | P1-019 | #174 |

## Chat

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-030 | Local model chat replies in the language of the message | feat | ✅ done | any | - | #176 |
| P1-031 | Chat window design: the board chose the same layout and behaviour as Claude's chat (14/12/2026), in our own code and brand | design | ✅ done | board | - | - |
| P1-032 | Split the chosen chat design into build rows (P1-033 to P1-037) | design | ✅ done | any | P1-031 | - |
| P1-033 | Composer like Claude's chat: + menu, mic and send in the box; footer with project, Local, branch, model and mode; features not built yet shown grey with their phase | feat | ✅ done | any | P1-032 | - |
| P1-034 | Model and source picker in the footer, like Claude's model menu: Claude session or a local gateway model, switched in one click | feat | ✅ done | any | P1-033 | - |
| P1-035 | Several saved local gateways (for example FreeLLMAPI and OmniRoute), each with its models in the picker: split into P1-095 to P1-099 | feat | ✅ done | any | P1-034 | #247 |
| P1-036 | Footer shows the git branch of the session's folder (read only) | feat | ✅ done | any | P1-033 | - |
| P1-037 | Follow Claude's chat: at each tech watch, compare its composer with ours and add a row for each change | chore | 🟢 ready | day | P1-033 | - |
| P1-038 | CI: the macos-26-intel jobs were cancelled after 15-20 minutes without starting (no runner) on #190 and #191; check the runner label or drop the Intel leg | bug | ✅ done | any | - | #190 |
| P1-039 | A new Claude chat starts with the model and effort picked under the box (`--model`, `--effort`, allow-listed) | feat | ✅ done | any | P1-034 | - |
| P1-040 | Model menu like the reference chat: "Model" button, source then model then effort in nested lists, local gateway models too | feat | ✅ done | any | P1-039 | - |
| P1-041 | The working folder, the chat list and New chat move under the box (one place), the row above the chat goes | feat | ✅ done | any | P1-040 | - |
| P1-042 | Two voice buttons like the reference chat: dictation (mic, asks once with the privacy notice, then works) and voice talk (grey, phase 9) | feat | ✅ done | any | P1-033 | - |
| P1-043 | New chat in one click: in the + menu and as a button next to the folder under the box | feat | ✅ done | any | P1-041 | - |
| P1-044 | "Needs you" shows the whole ZenArch mark, never the arc alone (board 14/12/2026) | bug | ✅ done | any | - | - |
| P1-045 | Usage line under the box from the session's own status line: 5h and 7d limits, model, effort, context used, cache warm or cold | feat | ✅ done | any | P1-033 | - |
| P1-046 | Permission mode for new chats in the footer and the + menu, allow-listed (never bypass or skip permissions, rule 4) | feat | ✅ done | any | P1-039 | - |
| P1-047 | A new chat starts quietly: its terminal opens minimized, nothing to type, the chat appears in the cockpit | feat | ✅ done | any | P1-071 | The plugin channel (`--channels plugin:zenarch@zenarch-local`, allowed by managed settings) starts with no confirmation: tried live 14/12/2026. `QUIET_START` follows the plugin check |
| P1-048 | The chat box is always on: with no open chat, the first message starts a new Claude chat in the last folder and is sent when it is ready | feat | ✅ done | any | P1-043 | - |
| P1-049 | Godmode: Bypass permissions in the permission menu, after a warning, audited (board amendment to rule 4, 14/12/2026) | feat | ✅ done | board | P1-046 | - |
| P1-099 | Core: `assistant.json` keeps a list of saved gateways (id, name, endpoint, images), each with its own owner-only key file, and the active gateway and model; the old single gateway is read as the first one, `readSettings().local` stays the active one | feat | ✅ done | any | P1-034 | #247 |
| P1-095 | Server: `/api/assistant` lists the saved gateways (key set or not, never the key), adds, edits, removes one and picks the active gateway and model; a saved key goes only to its own gateway; every change audited | feat | ✅ done | any | P1-099 | #247 |
| P1-096 | UI: the Local model card lists the saved gateways, with add, edit, test and remove for each | feat | ✅ done | any | P1-095 | #247 |
| P1-097 | UI: the model picker shows each saved gateway as a source with its own models; one click switches gateway and model | feat | ✅ done | any | P1-095 | #247 |
| P1-098 | Docs: several saved gateways in `docs/local-model.md` | docs | ✅ done | any | P1-096, P1-097 | #247 |

## Easy install (board 14/12/2026: install and launch must suit non-technical users, no manual steps)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-060 | The installers start ZenArch at the end: desktop icon, autostart and the cockpit opens in the browser, nothing to type | feat | ✅ done | any | - | #111 |
| P1-061 | Windows installer: Node.js 24 missing, ask once (Y/n), install it with winget, refresh PATH and go on; if winget is missing, the current message | feat | ✅ done | day | - | #111 |
| P1-062 | Branded installer screen: the ZenArch mark drawn in the terminal, brand colours, one line per step with a tick, a short final line; our own design (board 14/12/2026) | feat | ✅ done | any | P1-060 | #111 |
| P1-063 | The same branded banner when `zenarch` starts from a terminal; never from the icon or autostart, which keep no window | feat | ✅ done | any | P1-062 | #111 |
| P1-064 | Connect Claude Code from the cockpit in one click: show the change, write it on click (`setup` and the MCP entry); the server is read only today, so the design comes first | feat | ✅ done | any | P1-003 | [design](../docs/design/P1-064-connect-claude-code.md), L1 answered A 15/12/2026 |
| P1-065 | `zenarch uninstall`: one command turns autostart off, removes the icon and our Claude Code hooks (backup first); the data folder stays | feat | ✅ done | any | - | #111 |
| P1-066 | Clean-PC test of the installers in Windows Sandbox with no Node.js: one line gives a running cockpit (board 15/12/2026: 0.1.0 released without it) | test | 🙋 board | day | P1-061 | Script ready: `scripts/sandbox/run.ps1`; Windows Sandbox is off on the build PC (an admin turns on Containers-DisposableClientVM, restart), then run it and read `scripts/sandbox/out/result.txt` |
| P1-067 | Release notes say plainly that macOS and Linux were not tried live yet (P1-017, P1-018) | docs | ✅ done | any | - | #111 |
| P1-068 | Flaky CI tests on Node 24: local model routes (ubuntu) and cockpit-to-channel (macOS) failed once on #197 and passed on rerun | bug | ✅ done | any | - | #197 |
| P1-069 | Reserve the ZenArch names the board chooses (npm org, other registries) before or with the release | chore | 🙋 board | board | - | #111 |
| P1-101 | Publish on npm: on hold until the board asks for it (15/12/2026); the same PR sets `ON_NPM` to true and points the installers at npm | chore | 🙋 board | board | P1-069 | #111 |
| P1-070 | The chat reply works when ZenArch runs as a Claude Code plugin: the instructions name no fixed tool prefix, and `setup` also allows `mcp__plugin_zenarch_zenarch__zenarch_reply` | bug | ✅ done | any | - | Live test 14/12/2026: the message arrived, the answer stayed in the terminal |
| P1-071 | A new chat launches with `--channels plugin:zenarch@zenarch-local` when the plugin is installed, allowed by managed settings and not shadowed by a hand-registered `zenarch` server; else the old development flag | feat | ✅ done | any | P1-070 | Claude Code suppresses a plugin server that duplicates a manual one (debug log 14/12/2026) |
| P1-072 | Installer: add the local marketplace and the `zenarch` plugin, then allow its channel in managed settings with one admin prompt; merge into an existing managed-settings.json, never overwrite it; remove a hand-registered `zenarch` server after a backup | feat | ✅ done | any | P1-071 | Board OK for one admin question (14/12/2026) |
| P1-102 | Server: `GET /api/connect-claude` shows the plan of `zenarch setup` and a plan id; no write | feat | ✅ done | any | P1-064 | [design](../docs/design/P1-064-connect-claude-code.md) |
| P1-103 | Server: `POST /api/connect-claude` writes only the plan shown (409 when the file changed), human source only, backup first, audited `claude.connect` | feat | ✅ done | any | P1-102 | [design](../docs/design/P1-064-connect-claude-code.md) |
| P1-104 | UI: the "Connect Claude Code" card shows the changes, then Connect; the administrator step stays a command to copy | feat | ✅ done | any | P1-103 | [design](../docs/design/P1-064-connect-claude-code.md) |
| P1-105 | Undo from the backup while the file still matches, audited `claude.connect-undo`; docs in `docs/chat.md` | feat | ✅ done | any | P1-103 | [design](../docs/design/P1-064-connect-claude-code.md) |
| P1-106 | Live check on the board PC: connect, undo and connect again from the cockpit, with the real Claude Code settings. Checked 16/12/2026 on a copy of the real file: the undo gave it back byte for byte, and was refused after another program changed the file. Left: the real file | test | 🙋 board | board | P1-104, P1-105 | [design](../docs/design/P1-064-connect-claude-code.md) |

## Network map (board 14/12/2026)

The home map becomes the network map: ZenArch in the centre, every tool a node linked only to it (AGENTS.md rule 14).

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-050 | Map centre is ZenArch (opens the assistant); each connected tool is a node on the first ring, its sessions and agents grouped around it; links only to the centre | feat | ✅ done | any | - | - |
| P1-051 | Live links: a link flows while its tool sent an event in the last minute, takes the tool's status colour, and stays still under reduced motion | feat | ✅ done | any | P1-050 | - |
| P1-052 | Tools from the adapter catalog that are not connected appear faint, marked "install wizard, after 0.1" (the wizard's place) | feat | ✅ done | any | P1-050 | #209 |
| P1-053 | Click a tool node: a small panel with status, last contact, sessions and how many need you | feat | ✅ done | any | P1-050 | - |
| P1-073 | Turn the map like a street map (Shift+drag, right-drag, two-finger twist, keys [ and ]); a compass button and N go back to north; labels stay upright | feat | ✅ done | any | P1-050 | - |
| P1-074 | One "+" add slot in the largest gap of the first ring replaces the faint catalog tools; it opens a picker of the tools not connected | feat | ✅ done | any | P1-052 | - |
| P1-075 | Carry reportsTo from the agent-company adapter to the UI rows (data for the company tree) | feat | ✅ done | any | - | - |
| P1-076 | Draw each company as a tree with +/− collapse per directly linked node, and a red animated link when the assistant contacts a deep agent directly | feat | ✅ done | any | P1-075 | - |
| P1-077 | A real signal for the red direct link: record when the assistant contacts a specific agent (through the event bus, policy engine and audit log, rule 14) and feed it to the map as row key to time; the drawing is ready behind `directLinks` | feat | ✅ done | any | P1-076 | - |
| P1-078 | Elastic map: drag a hub or an agent and its links pull like rubber strings; linked nodes follow and settle back (own spring simulation, runs only while something moves); static under reduced motion | feat | ✅ done | any | P1-076 | - |
| P1-079 | Force-graph look: the centre drags too and the whole map follows; links are elastic curves that trail motion and settle; an open hub shows its agents as plain linked nodes (no circle), with a light push so nodes never overlap; no idle loop, static under reduced motion | feat | ✅ done | any | P1-078 | - |
| P1-087 | Centre glow in the overall state, the most urgent wins: red needs you or an agent error, yellow stuck or quota near the limit, green working, grey idle; opacity-only, static under reduced motion, the word in the title and legend | feat | ✅ done | any | P1-050 | - |
| P1-088 | A calm blue token `auto` (own value, WCAG AA in both themes) and the rule: blue = the assistant carries tasks on its own without the board, shown only from a real signal | design | ✅ done | any | P1-087 | - |
| P1-089 | A real auto-run signal for the blue glow: the assistant (or a night run from the task board) records that it carries tasks on its own, with start and end, through the event bus and audit log; the map passes it to `overall()` | feat | ✅ done | any | P1-088 | - |
| P1-090 | One hub per container (agent company) so companies of one tool never mix; the container name above its top agent, or under a closed hub, clipped with the full name in the title | feat | ✅ done | any | P1-076 | Real Paperclip on the board PC: two companies (9 and 12 agents) were one collapsed hub named after the tool |
| P1-091 | Sessions grouped by project folder on the map: tool, one node per folder, its sessions; one folder adds no level; the label is the folder name | feat | ✅ done | any | P1-050 | - |
| P1-092 | Full folder path in the folder node title only (board 4a, 15/12/2026): the situation report carries it only for the local UI on 127.0.0.1 (`/api/sitrep` and its live stream), never in the MCP tools, the CLI or a copied report; two folders with the same last name stay two nodes | feat | ✅ done | any | P1-091 | - |
| P1-093 | One node per tool, then its containers: each tool is one node linked to the centre; its containers (agent companies, project folders) branch from it with their name, agents in their reportsTo tree under their container; +/− per tool and per container, a container with more than 8 rows starts closed | feat | ✅ done | any | P1-090 | - |
| P1-094 | Centre glow as a tight ring on the edge of the centre circle, not a wide faint halo; same state colours, opacity-only crossfade and needs-you breathing (board note 15/12/2026) | feat | ✅ done | any | P1-087 | - |
| P1-100 | Sunflower layout for many small nodes: folders around the session tool, sessions around each folder, containers around their tool, agents around their container, in a golden-angle spiral (radius from sqrt(i)); the parent moves out from the centre by the room it needs; a closed tool or container keeps no room; an opened container blooms its rows out of it | feat | ✅ done | any | P1-093 | - |

## Map notes after 0.1.0 (board 15/12/2026, target 1.0.x)

Later work from the board's look at the network map. Never before 0.1.0: each row needs the release (P1-003).

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-083 | Nodes and labels are too small when the map is fit to the panel: keep them readable at the fit zoom | bug | ✅ done | any | P1-003 | - |
| P1-084 | Links still look nearly straight: a more rubbery network look | feat | ✅ done | any | P1-003 | - |
| P1-085 | A dragged centre stays where it is dropped (board 5a, 15/12/2026): it does not spring back, the other nodes keep their elastic behaviour around it, fit still holds it | feat | ✅ done | any | P1-078 | - |
| P1-086 | Links coloured along the path from the centre to an alerting node, plus that node's own glow (board 15/12/2026) | feat | ✅ done | any | P1-003 | - |
