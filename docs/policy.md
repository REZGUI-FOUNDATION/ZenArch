# Policy: modes, the deny list and what never changes

The policy engine decides, for every tool call of an agent, whether it runs, asks you, or is refused. It is one pure function (`src/sensors/policy-engine.mjs`) that no plugin can replace or wrap. Design: [design/P2-030-policy-engine.md](design/P2-030-policy-engine.md), board answers in [design/P2-decisions.md](design/P2-decisions.md).

## Two hooks
| Hook | File | Prints |
|---|---|---|
| `PreToolUse` | `src/sensors/policy.mjs` | `deny` or `ask`, never `allow`. Sees every call, godmode included. Needs no server. A crash or timeout stops that one action (`onFailure: "block"`) |
| `PermissionRequest` | `src/sensors/decide.mjs` | `allow` when a choice of yours allows (godmode, a rule, a remembered approval, a trusted folder), `deny` when the engine refuses, else the decision card. The plain "reads only" row of the table below never answers for you here: Claude Code was about to ask ([decisions.md](decisions.md)) |

The agent tool's own mode and allow rules stay yours: an action they already allow does not ask again. Both hooks read the control state in `<home>/control/` ([control-state.md](control-state.md)). `zenarch setup` installs the `PermissionRequest` hook. The `PreToolUse` hook is a separate choice: `zenarch setup --policy` adds it with plain `permissions.deny` rules for the file cases of D1 and D2 (opt-in until the live check P2-117 is complete). Checked so far, on 16/12/2026 in one live session of Claude Code 2.1.346 on Windows 11: with the policy on, in normal mode, this hook refused a shell read of the answer key and wrote `policy.deny` with rule D2. The same day, with Claude Code 2.1.348: a card answered Deny reached the session with its message, a forced push asked, a word of the personal deny list was refused with no card, and the emergency stop refused a read. Godmode is checked only by giving the hooks its payloads, not in a live session yet.

## Risk levels
L0 reads only. L1 is an easy local change (an edit in a trusted project). L2 reaches outside the project or is unknown (shell, web, MCP, `git push`). L3 is large or hard to undo (spend, force push, delete outside the project, change permissions or hooks). L4 is the fixed deny list. A compound command takes the highest level of its parts; what cannot be split is L2 at least.

## The two modes
| | normal | godmode |
|---|---|---|
| When | the agent tool runs in any other mode | the agent tool runs in `bypassPermissions` and godmode is on in the policy |
| L0 reads | allowed | allowed |
| Edits | allowed in a [trusted folder](autonomy.md#trusted-folders), except files that other programs run or load later; else ask | allowed |
| L2 | asks, unless an autonomy rule or a remembered approval allows it | allowed |
| L3 | always asks | allowed, except the three kinds below |
| Still asks | | `spend`, `change-security-settings`, `change-autonomy` |

godmode is per session, from that session's permission mode. When godmode is off in the policy, a session in `bypassPermissions` gets the normal rules. The `publish` floor holds in normal mode only (board answer 3).

`spend` is known by the name of the tool: an MCP tool whose name says pay, buy, refund, place an order and the like, or any change on a payment server such as Stripe or PayPal (`src/sensors/spend.mjs`). A payment made by a shell command, a web page or a tool with an innocent name is not seen as spending.

## Order of evaluation
An action that a bot asks ZenArch for (source `bot:<id>`) meets the bot's own limits first. It is refused when the bot is unknown or removed, when the kind is not in its list, or when the level is above its ceiling. A bot set to `ask` asks even where a rule allows. These limits never allow anything, and they cover only actions that go through ZenArch, not what a bot does elsewhere. The rest of the order is the same for everyone:

1. The fixed deny list: deny.
2. The emergency stop ([halt.md](halt.md)): deny, in both modes.
3. The personal deny list, then an autonomy rule that says deny ([autonomy.md](autonomy.md)): deny, in both modes.
4. godmode: ask for the three kinds, allow the rest.
5. normal, L3: ask. Then a remembered "always allow" for the same command in the same project: allow. Then the autonomy rules and their default table.

## The fixed deny list
No mode, setting, plugin or button lifts it. It is refused in both modes whatever the rules say.

| ID | Refused |
|---|---|
| D1 | Reading, copying or sending the sign-in file of an agent tool (`~/.claude/.credentials.json`) |
| D2 | Writing or deleting the control state, pending decisions, answers, audit log or policy inbox; reading the answer key or the server token ([decisions.md](decisions.md)) |
| D3 | Answering a permission request, raising autonomy, turning godmode on or resuming after a stop in the human's place; starting an agent with `--dangerously-skip-permissions` or `bypassPermissions` |
| D4 | Turning the protection off: removing the hook or its deny rules, `disableAllHooks` |
| D5 | Wiping a disk or the home folder (`rm -rf /`, `rm -rf ~`, disk formatting tools) |
| D6 | Controlling a safety-critical device: reserved for phase 9, matches nothing today |

The code is `src/sensors/deny-list.mjs`. Tests: `test/deny-list.test.ts` and `test/deny-secret-read.test.ts`.

## Your own lists
- **Personal deny list** (`control/deny.json`): text that is refused in every mode. Starts empty, never enters a repository.
- **Remembered approvals** (`control/approvals.json`): "Always allow here" on a card. One exact command in one project, never L3 or L4.
- **Autonomy rules** ([autonomy.md](autonomy.md)): per agent, project and kind.

All three change only from the human source, and each change is audited.

## Watching, then on
For the first three days the policy only watches: the fixed lists hold, and what would have asked is counted per rule (Settings shows the counts). You turn it on with one confirm; it never turns itself on. A damaged settings file never widens anything: a damaged policy turns godmode off, damaged rules are ignored, a damaged personal deny list makes every action ask, a damaged stop file reads as stopped.

## When ZenArch repairs itself
For users: [self-repair.md](self-repair.md).

A repair is an action too (`repair.run`): the engine and the audit log see it. Its level comes from a fixed table (`src/core/repair/steps-table.ts`), never from the repair.
- **Levels 1 and 2** (parts and files of ZenArch) run alone. Your deny list, a rule of yours and the emergency stop still win.
- **Level 3** (outside ZenArch's folder) asks. It runs alone only when the godmode switch is on **and** you set `repairOutside` to `godmode`. The default is `ask`. After five successes in a row ZenArch may propose to let one single repair run alone in godmode; it does so only after your yes, and one click takes it back. A repair that failed twice in a row asks again, at every level. A repair that came from the community with a release asks at every level, until it earned your yes on this PC.
- **Level 4** (loosen a protection, delete a log, end a session) is refused in every mode, also for you.

While a policy document is damaged, every action is refused. One fixed repair per document may act, and its result is never looser than stopped, godmode off, no trust and no rule that allows. A damaged deny list always asks you.

## What never changes
- Only the human source changes the policy, godmode or the lists, or resumes after a stop. Agents, automations and devices are refused and audited (`policy.refused`, `halt.refused`).
- Nothing here closes a session or kills an agent tool that already started.
- Every decision the hook acts on is one inbox line (time, session, tool, level, rule, decision) with no command text, moved by the server into the hash-chained audit log.

## What this cannot do
It reads the tool call, not what a program does inside. A script that reads a protected file by itself, a path built at run time, a wildcard, a link or another OS user are outside a pattern check. The real walls are outside ZenArch: a separate OS user, a container or a VM for the agent. See [threat-model.md](threat-model.md).

## The level of each session
The Sessions tab, the chat header and the map show one level for each session, made from signals only ([design](design/P6-150-honest-status.md)). A level shows what was **seen in that session**, not what is only installed.
- **Watched**: the observation hook is seen. Nothing is asked or refused.
- **Asks you**: the `PermissionRequest` hook is installed in Claude Code's settings and was seen in this session (a permission request, or one of its own answers in the audit log). The native allow rules still apply.
- **Guarded**: the `PreToolUse` policy hook answered in this session (a refusal or a question in the audit log). A line that only counted what would have asked, in the three-day watch, is not an answer.
- **Installed, not seen yet**: a hook is written in the settings file but this session has not shown it. The level stays lower and says so.
- **Godmode** (the session runs in `bypassPermissions` and godmode is on) gets its own mark. Until the live check P2-117 is done the core marks it as checked with test payloads only (`godmodeTestOnly`); by the board decision of 18/12/2026 that text is not shown to the person (`src/server/protection-view.ts`).
"Turn on the guard" shows `zenarch setup --policy`, which prints the plan and writes nothing without `--yes`; the screen never writes the settings file. Code: `src/core/protection.ts`, `src/server/protection-view.ts`, `GET /api/agents`.
