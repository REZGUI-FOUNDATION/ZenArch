# The audit log

ZenArch writes who did what into an append-only audit log, chained with sha256, so a changed line can be found. This page says what the chain proves, what it does not, and how to check it. Design: [docs/design/P4-003-audit-verify.md](design/P4-003-audit-verify.md).

## Where it is and what a line holds
- Files: `<home>/audit/YYYY-MM-DD.jsonl` (UTC day), owner-only. `<home>` is `~/.zenarch` or `ZENARCH_HOME`.
- One JSON line per entry: `seq` (1, 2, 3...), `ts`, `actor`, `action`, an optional `target` and `detail`, `prev` (the hash of the entry before, 64 zeros for the first) and `hash` (sha256 of the entry without its hash, keys sorted). The chain runs across day files.
- Entries name actors, actions and targets. They are not meant to hold content such as file text or chat messages.
- ZenArch refuses to add to a file whose last line is broken (`src/core/audit.ts`). It goes on in a new file instead; see [After a break](#after-a-break).
- The server, the guardian and short commands such as `zenarch run` all add to the same chain. Each one reads the last entry and adds the next under one lock across processes, the file `audit/append.lock` (`src/core/append-lock.ts`), so two writers never fork the chain. The control record logs (`control/<name>.jsonl`) use the same lock, one file per log. A lock left by a process that ended, or older than 10 s, is taken over.

## Check it
```bash
zenarch audit verify
```
- Exit 0: `ok: <n> entries, head <seq>:<first 12 hex of the hash>`.
- Exit 3: `holds across <n> explained break(s)`. The chain is whole, but ZenArch had to start a new file. The reason, the SHA-256 of the old file and the hash of the first entry after it are printed. See [After a break](#after-a-break).
- Exit 1: `broken: audit/<day>.jsonl line <n>: <reason>`. The command never repairs or rewrites the log: a broken log stays as evidence.
- Exit 2: a usage error. `--json` prints the result as JSON; `--home <dir>` checks another data home.

The Security & audit view in the browser (`GET /api/audit`) shows the same check with the newest entries.

## After a break
A crash in the middle of a write can leave half a line. A clock that goes back makes the next entry older than the last one. In both cases the log would refuse every entry, and ZenArch does nothing without its audit line. So ZenArch repairs it (`src/core/audit-segment.ts`):

1. The old file stays exactly as it is. No line is deleted or rewritten.
2. A new file starts, named `YYYY-MM-DD.<n>.jsonl`. Its first entry is `audit.segment`. It holds the reason, the name, size and SHA-256 of the whole old file, the last good entry, how many lines cannot be used and how many known entries are gone.
3. The chain goes on from the last good entry, by number. After a clock that went back, the new entries carry the right time, and the first one keeps both times.

**A repair never turns a changed log into a good one.** `audit verify` gives exit 3 only when the damage is what a crash leaves: one last line that is not JSON, or that lost its end. It stays exit 1, also after the new file was started, when:
- the old file changed after the repair (its SHA-256 is another one; both are printed);
- the last line is whole but its content was changed;
- more than the last line is damaged;
- an earlier line is wrong, whatever the state of the last one;
- entries that ZenArch had seen while it ran are gone;
- the new file does not start with its reason, or names another file.

A repair waits while everything is stopped ([halt.md](halt.md)), and a clock less than two minutes behind is left to pass by itself.

## What the chain proves
| Change on disk | Found? | Reason given |
|---|---|---|
| A value edited in a line | yes | `hash does not match the content` |
| A line deleted or inserted in the middle | yes | `seq is <n>, expected <m>` |
| Two lines swapped | yes | `seq is <n>, expected <m>` |
| A line replaced by one with a valid hash of its own | yes | `prev does not match the previous hash` |
| A torn last line (a crash in the middle of a write) | yes | `torn last line` |
| A last line turned into garbage | yes, as an explained break (exit 3) | the old file and its SHA-256 are kept |
| **Lines cut from the end** | **only with `--head`** | a shorter chain is still a valid chain |
| The whole log rewritten from the first line | no | whoever can write the files can rebuild a chain |

`test/audit-tamper.test.ts` runs the first five cases through the command.

## Keep a head to catch a cut tail
Note the head that `zenarch audit verify` prints (for example `head 412:3f9a0c1b2d4e`) somewhere ZenArch cannot write: a password manager, paper, another machine. Later:
```bash
zenarch audit verify --head 412:3f9a0c1b2d4e
```
Exit 1 with `cut or changed at or before seq 412` means the entry you noted is gone or changed. ZenArch never sends the head anywhere: a remote timestamp service would send data off your PC (AGENTS.md rule 5).
