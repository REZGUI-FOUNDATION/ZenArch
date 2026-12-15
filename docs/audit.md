# The audit log

ZenArch writes who did what into an append-only audit log, chained with sha256, so a changed line can be found. This page says what the chain proves, what it does not, and how to check it. Design: [docs/design/P4-003-audit-verify.md](design/P4-003-audit-verify.md).

## Where it is and what a line holds
- Files: `<home>/audit/YYYY-MM-DD.jsonl` (UTC day), owner-only. `<home>` is `~/.zenarch` or `ZENARCH_HOME`.
- One JSON line per entry: `seq` (1, 2, 3...), `ts`, `actor`, `action`, an optional `target` and `detail`, `prev` (the hash of the entry before, 64 zeros for the first) and `hash` (sha256 of the entry without its hash, keys sorted). The chain runs across day files.
- Entries name actors, actions and targets. They are not meant to hold content such as file text or chat messages.
- ZenArch refuses to add to a log whose last line is broken, so a damaged log is never extended (`src/core/audit.ts`).

## Check it
```bash
zenarch audit verify
```
- Exit 0: `ok: <n> entries, head <seq>:<first 12 hex of the hash>`.
- Exit 1: `broken: audit/<day>.jsonl line <n>: <reason>`. The command never repairs or rewrites the log: a broken log stays as evidence.
- Exit 2: a usage error. `--json` prints the result as JSON; `--home <dir>` checks another data home.

The Security & audit view in the browser (`GET /api/audit`) shows the same check with the newest entries.

## What the chain proves
| Change on disk | Found? | Reason given |
|---|---|---|
| A value edited in a line | yes | `hash does not match the content` |
| A line deleted or inserted in the middle | yes | `seq is <n>, expected <m>` |
| Two lines swapped | yes | `seq is <n>, expected <m>` |
| A line replaced by one with a valid hash of its own | yes | `prev does not match the previous hash` |
| A torn last line (a crash in the middle of a write) | yes | `torn last line` |
| **Lines cut from the end** | **only with `--head`** | a shorter chain is still a valid chain |
| The whole log rewritten from the first line | no | whoever can write the files can rebuild a chain |

`test/audit-tamper.test.ts` runs the first five cases through the command.

## Keep a head to catch a cut tail
Note the head that `zenarch audit verify` prints (for example `head 412:3f9a0c1b2d4e`) somewhere ZenArch cannot write: a password manager, paper, another machine. Later:
```bash
zenarch audit verify --head 412:3f9a0c1b2d4e
```
Exit 1 with `cut or changed at or before seq 412` means the entry you noted is gone or changed. ZenArch never sends the head anywhere: a remote timestamp service would send data off your PC (AGENTS.md rule 5).
