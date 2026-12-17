# When ZenArch repairs itself

ZenArch checks its own parts, repairs what it safely can, and asks you about the rest. It uses no model for this. Each repair is checked afterwards by the same check that found the fault. If the fault is still there, ZenArch puts back what it changed where it can, and tries the next repair.

Design, with the reasons: [P6-090](design/P6-090-self-repair.md). The rules of the policy: [policy.md](policy.md).

## What it repairs alone
| Fault | What ZenArch does |
|---|---|
| The server crashed or froze | A small guardian starts it again. If it does not stay up, a safe page opens on the same address, with Retry |
| The last line of the audit log is cut, or the PC clock went back | It starts a new file and says why. No line is ever deleted ([audit.md](audit.md)) |
| A settings file of ZenArch is damaged | Some files come back by a fixed repair, never looser than before: stopped, godmode off, nothing allowed ([control-state.md](control-state.md)) |
| The index is damaged | It removes the index. The journal holds everything, and the next reader builds the index again |
| A connected tool stops answering | It tries once more, then asks less often |
| An isolated plugin crashed too often | One clean start |

After three tries in ten minutes it stops trying, sets the part aside and tells you. A damaged file is kept beside the new one, except the index.

## What it asks first
- **Anything outside ZenArch's own folder**, such as putting its hooks back into your agent tool's settings. You may let this run alone in godmode with the setting `repairOutside`. New or changed hooks still ask.
- **A damaged file that may hold a protection or your own work.** ZenArch shows that it has a good copy, and waits.
- **Every repair that did not come from the core**: one learned on this PC, or one shared by the community. It asks each time.
- **After five successes in a row** ZenArch may propose to stop asking for one repair. It changes only with your yes, and one click takes it back. Two failures in a row make a repair ask again.

## What it only tells you
A disk that is almost full, a settings file of your agent tool it cannot read, hooks that went silent, hooks that belong to another copy of ZenArch on this PC, a damaged file with no good copy. It deletes nothing to make space.

**The same fault three times** is a warning, also when each repair worked: something keeps causing it.

## What it never does
In any mode, also when you ask:
- loosen a protection, a deny list, a permission or a trusted folder;
- delete a log;
- end an agent session;
- touch a key or spend money;
- run a command that came from a repair. A repair is a list of names, and the steps behind the names are in ZenArch's code.

## A fault it does not know
ZenArch tells you, and shows a short text: codes and numbers, no path, no message, no secret. If you say yes, that text goes to a session you marked as lead ([lead.md](lead.md)). ZenArch starts no session and no model by itself, so with no connected lead it has nothing to offer and says so.

The session is your own agent tool. The text goes where that tool sends its work.

Its report comes back only if an autonomy rule lets that session call the tools of ZenArch ([autonomy.md](autonomy.md)). Without one, the policy stops the report, and the fault stays open.

The answer is only text for you, unless it holds a repair made of steps ZenArch knows. ZenArch checks that repair. Then it asks you before it runs. The list of steps is short today, so most answers will be words.

## Where to see it
- The Health page shows each part, what waits for you, the last repairs and what ZenArch learned. It also shows the faults ZenArch cannot repair, and a fault that keeps coming back. It is on the PC only.
- Every repair that changes something is in the audit log, before it runs.

## From the terminal
- `zenarch repair` runs the same checks as the Health page and prints, for each part that is not sound, what is wrong and what ZenArch would do (and whether it does it alone or asks you). It changes nothing. If all is sound it prints "All is well."
- `zenarch repair --yes` runs the repair engine: the same levels, the same limits (three tries in ten minutes), the same audit lines and incident records as a round of the server. A repair that asks for your yes, one that is never allowed, and a part that was set aside are listed as "needs you"; the command never answers for you. Answer on the Health page.
- If the server runs, the command goes through it, because the plugins and adapters live only in its memory (the Health page routes, with the token of the data home). If it is down, only the parts that live in files are checked, the output says so, and `zenarch restart` starts it. A second engine never runs beside a running server.
- `--json` prints the same as JSON. The exit code is 0 when all is well or all was repaired, and 1 when something is left.
- `zenarch restart` stops the background server and starts it again on the same port, with the guardian if it had one. The open page stays signed in. The Restart and Repair buttons of the Health page use `POST /api/restart` and `POST /api/policy/repair/run`.


## A fault always speaks: problem codes
Every fault has a **code** like `ZEN-CHAT-03`, one plain sentence in English and Arabic, what ZenArch does about it, and one button (retry, open the Health page, repair, restart, open Settings, connect). The table is `src/core/problems-table.ts`. A code is never reused.
- ZenArch keeps the problems that are open now in `problems.json` in its data folder: the code, how many times, the first and last time, and at most a safe word such as the part name. Never a message, a path or a key. A repeat adds to the count. A restart does not lose an open problem.
- `GET /api/problems` lists them, newest first. `POST /api/problems/seen` says you saw one. The live stream sends a `problem` event at each change. The assistant reads them with the tool `zenarch_open_problems`.
- A page of the server that fails answers with `{ error, code, ref }`. The `ref` is a short random id. The server log (readable by you only) holds the same `ref` with the stack. Give the ref to whoever helps you.
- An error that nobody caught is `ZEN-CORE-01`. A promise that fails with nobody listening is recorded and the server goes on. An exception that nobody caught is recorded, then the server ends with code 1 as before, so the guardian starts it again.

### A part that goes quiet
Each change of a part from sound to not sound opens one problem with the code of its symptom (a sensor, a plugin, an adapter, the index, the audit log, a settings file, the disk). The return to sound closes it. One round after another does not repeat it. A repair that ZenArch made by itself leaves one line of level "info" (`ZEN-REPAIR-01`, "fixed by itself"), not an alarm. A part that ZenArch set aside has its own line (`ZEN-REPAIR-03`).

A part that flaps stays listed, but a fall within 10 minutes of its last return to sound is already marked as seen, so it does not interrupt you again.

What may interrupt you is decided by the attention level and the quiet hours ([P2 decisions](design/P2-decisions.md)): a broken part counts as "important" for the phone push, a weak part and an info line never push, and the quiet hours hold the push as for any alert. They never decide whether the page lists a problem.

### In the terminal and in the docs
An error printed by `zenarch start`, `restart`, `repair`, `doctor`, `update`, `setup`, `backup` or `restore` ends with its code and what to type next, for example `ZEN-BACKUP-01: <what ZenArch does> Type: zenarch doctor`. The exit codes and the `--json` output are the same as before. Every code, with its sentence, is in [problems.md](problems.md), which a script makes from the table.

A `catch` that drops its error is refused by `npm test` (`scripts/silent-catch.mjs`), unless the line `// silent: <reason>` is in it or just above it. Where a person started the action or sees the part, the catch reports a code instead.

## How to turn it off
| To stop | Do this |
|---|---|
| Starting again after a crash | Settings, "Start again after a crash", or start with `zenarch --no-guardian` |
| Repairs, for now | The emergency stop ([halt.md](halt.md)). It also stops everything else. Only a try that changes nothing goes on |
| Repairs that run alone, for good | An autonomy rule ([autonomy.md](autonomy.md)): `{ "agent": "repair", "kind": "call-mcp-tool", "decision": "ask" }`. With `deny` no repair that changes something runs. Saving replaces all your rules, so send the others too |
| Repairs from the community | Turn off one, or all of them, on the Health page |
| Repairs outside its folder in godmode | Set `repairOutside` to `ask`. This is the default |

ZenArch goes on checking, and goes on telling you.

## Help develop ZenArch
A repair your PC learned, and that worked five times, can help others. Three choices in Settings:
- **Ask me each time** (the start). You see the exact file. Share opens the project's public form in your browser, and you send it there yourself.
- **Always share.** ZenArch opens the public issue through `gh`, the GitHub tool you signed in to, under your name. At most three a week. Every one is listed with its link.
- **Never.** Nobody is told that you refused.

**What is in the file:** the part, the symptom, the cause, the names of the steps, how often it worked, the system family, two version numbers, and two plain lines you may edit. **What is never in it:** a path, a name, a time, a message, a log line or a key. Do not write a name in the two lines: ZenArch cannot recognise every name.

A person reads each shared repair before it enters ZenArch. It reaches other people only with a release, and there it asks first. Details: [P6-091](design/P6-091-shared-learning.md) and [repairs/README.md](../repairs/README.md).

Nothing is sent before your choice, and nothing is counted. See [PRIVACY.md](../PRIVACY.md).
