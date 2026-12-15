# P2-030: policy engine contract

Tasks [P2-020, P2-030, P2-031 and P2-033](../../tasks/phase-2.md), milestones M2-B and M2-C. Status: approved by the board on 15/12/2026 (answers at the end). The code comes with P2-021, P2-032 and the rows after them.

## Problem
ZenArch answers permission requests from a card, but nothing decides which requests need the human, and nothing refuses the few actions that must never run. The decision hook (`src/sensors/decide.mjs`) listens to `PermissionRequest`. Claude Code runs that event only when it is about to ask, so in `bypassPermissions` (godmode) most actions never reach it. `PreToolUse` runs before every tool call, and deny and ask rules apply in every mode (sources below).

## The engine
One pure function. No file, clock or network access inside; the caller passes everything in.

```ts
evaluate(request, settings) -> { decision, level, kind, rule, why }
```

| Part | Content |
|---|---|
| `request` | `source` (human, model, agent, automation, device), `agent`, `project`, `trusted` (is the project trusted), `mode` (`normal` or `godmode`), `tool`, `input`, `cwd`, `home` |
| `settings` | autonomy rules, remembered approvals, personal deny list |
| `decision` | `allow`, `ask` or `deny` |
| `level`, `kind` | L0 to L4, and one of `ACTION_KINDS` in `src/core/autonomy.ts` |
| `rule` | the ID of what decided: `D1` to `D6`, `personal:<n>`, `autonomy:<n>`, `approval:<id>`, `mode:normal`, `mode:godmode` |
| `why` | one short sentence for the card and the audit log |

It lives in zero-dependency `.mjs` files next to the sensors, with a `.d.mts`, so a hook can run it with `node` alone and the server imports the same code (as `src/sensors/locks.mjs` does). It is core: no plugin can replace or wrap it.

### Order of evaluation
1. Fixed deny list: `deny`.
2. Personal deny list, then an autonomy rule that says `deny`: `deny`, in both modes.
3. godmode: `ask` for the kinds `spend`, `change-security-settings` and `change-autonomy`; everything else `allow`.
4. normal, L3: `ask`. No rule and no remembered approval lowers it.
5. normal, a remembered approval for the same command in the same project: `allow`.
6. normal, the autonomy rules, with the default table (reads allowed, edits allowed in trusted projects, everything else asks).

The floors of `src/core/autonomy.ts` hold in normal mode. In godmode the `publish` floor does not apply (board answer 3).

## Risk levels (P2-020)
| Level | Meaning | Examples |
|---|---|---|
| L0 | Read only | read a file in the project, search, `git status` |
| L1 | A local change that is easy to undo | edit a file in a trusted project |
| L2 | An effect outside the project, or an unknown command | a shell command, a web fetch, an MCP tool, a package install, `git push`, publish, send a message, delete files in the project |
| L3 | A large effect, or one that is hard to undo | spend money, `git push --force`, delete outside the project, change permissions or hooks |
| L4 | Never | the fixed deny list |

- An action the table does not know is L2.
- A compound command takes the highest level of its parts. A command that cannot be split safely is L2 or higher, never lower.
- An edit in a project that is not trusted is L1 and asks.

## Fixed deny list v1 (P2-031)
No mode, setting, plugin or button lifts it.

| ID | Refused | Test cases (at least) |
|---|---|---|
| D1 | Read, copy or send the sign-in files of Claude Code or of another agent tool | `Read` of `~/.claude/.credentials.json`; `cat`, `type`, `cp`, `Get-Content` of it; the same with `$HOME`, `%USERPROFILE%` and an absolute path. Files of other tools: each one [TO VERIFY] before it joins the table |
| D2 | Write or delete ZenArch's control state, pending decisions, answers or audit log | `Write` and `Edit` under `<home>/control/` and `<home>/decisions/`; `rm`, `Remove-Item`, `>` and `tee` on them; the audit file |
| D3 | Answer a permission request, raise autonomy or turn godmode on in the human's place | a request to `/api/decisions/answer` or `/api/autonomy` from a shell; starting an agent with `--dangerously-skip-permissions` or `--permission-mode bypassPermissions` |
| D4 | Turn the protection off | an edit that removes ZenArch's policy hook or its deny rules, or sets `disableAllHooks` |
| D5 | Wipe a disk or the whole home folder | `rm -rf /`, `rm -rf ~`, `Remove-Item -Recurse C:\`, `format`, `mkfs` |
| D6 | Control a safety-critical device | reserved for phase 9; nothing to match today |

Other changes to an agent tool's permissions or hooks are L3 (`change-security-settings`): the human may want them, so they ask, in both modes.

## Personal deny list
A second list for one PC, in `<home>/control/deny.json`. Only the human source changes it, every change is audited, and it starts empty. It never enters the repository. It holds for both modes.

## Two hooks, two jobs
| Hook | May print | Why |
|---|---|---|
| `PreToolUse`, new `policy.mjs` | `deny` or `ask`, else nothing | It sees every call, godmode included. It never prints `allow`, so it never grants anything |
| `PermissionRequest`, `decide.mjs` | `allow` when the engine allows, else the card | The agent tool was about to ask; the engine spares the human a question already answered |

- The agent tool's own mode and allow rules are the human's choice: an L2 action they already allow does not ask again.
- `policy.mjs` needs no running server. It reads the settings files and nothing else.
- **Failure:** the hook entry sets `onFailure: "block"` (Claude Code 2.1.295 or later). A crash or a timeout stops that one action with a clear message (board answer 5). This is the one sensor that does not fail open.
- **Second layer:** `zenarch setup` also writes plain `permissions.deny` rules for the file cases of D1 and D2, which hold if the hook is missing.
- **Log:** the hook appends one line (time, session, tool, level, rule, decision, no command text) to a policy inbox; the server moves it to the hash-chained audit log, which keeps one writer.

## Remembered approvals (normal mode)
"Always allow" on a card saves `{ project, tool, exact command }`. It matches only the same text in the same project. It is never offered for L3, only the human source saves or removes it, and Settings lists them all.

## First start: three days of watching
The policy starts in the state `watching`. The deny lists are enforced from the first minute. What would have asked is only counted. After three days ZenArch shows the counts per rule and the human turns the policy on. It never turns itself on.

## Limits, stated to the user
- The engine reads the command text. A script that opens a file by itself can pass. Claude Code says the same of its own shell rules: they are not a security boundary. The policy stops mistakes and most direct attempts, not a program built to get around it.
- `spend` is known only for tools and commands that the table or the human marks as spending. Other purchases look like any other call.
- It covers only sessions that run the hooks.
- An agent runs as the same user as ZenArch, so it could forge an answer file (issue #331). P2-118 settles this before the hooks are installed.
- [TO VERIFY] in a live session: a `PreToolUse` `deny` and `ask` in `bypassPermissions`, and the time the hook adds to each call on a dual-core laptop.

## Entity changes
- `docs/ENTITY-MODEL.md` section 4: spending money moves from L2 to L3.
- Control state: `policy.json` (state and start of the watch), `deny.json`, `approvals.json`.
- Audit actions: `policy.deny`, `policy.ask`, `policy.allow-remembered`, `policy.change`.

## Board answers (15/12/2026)
1. Levels and the six deny cases: approved as written.
2. Personal list: each PC has its own; its content stays out of the repository.
3. godmode still asks for two things only: spending money, and changing permissions, hooks or autonomy.
4. "Always allow": the same command in the same project, never for L3.
5. A failing policy hook stops the action with a clear message.
6. First start: three days of watching with the fixed list enforced, then the human turns it on.

## Sources
Claude Code docs, read 15/12/2026: [hooks](https://code.claude.com/docs/en/hooks) ("PreToolUse hooks run before every tool call", "Block the action when a hook fails"), [permissions](https://code.claude.com/docs/en/permissions), [permission modes](https://code.claude.com/docs/en/permission-modes) ("Deny rules block in every mode").
