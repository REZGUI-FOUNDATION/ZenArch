# P4-003: audit verification command and tamper tests

Task [P4-003](../../tasks/phase-4.md), milestone M4-C. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
The audit log (`src/core/audit.ts`) is a sha256 hash chain across day files, and `AuditLog.verify()` already walks it. The read-only view `/api/audit` shows the result. There is no command a user or a script can run, and no test that goes through the whole path: change one byte on disk, run the check, see the line named. Milestone M4-C is done when a tampered audit line is detected in a test.

## What the chain proves, and what it does not
- Detected today: an edited line (its hash no longer matches), a deleted or inserted line in the middle (`seq` and `prev` break), swapped lines, a torn last line.
- **Not detected by the chain alone: lines cut from the end.** A shorter chain is still a valid chain. Only a head remembered somewhere else (the last `seq` and `hash`) shows the cut. We say so plainly in the docs.

## Options for the cut tail
| Option | Verdict |
|---|---|
| A. A head file next to the log | Weak: whoever cuts the log edits the head too. Not done. |
| B. The command prints the head; the user may pass it back later (`--head <seq>:<hash>`) | Honest, free, works offline. **Recommended.** |
| C. Send the head to a remote timestamp service | Refused: data leaves the PC (rule 5). |

## Recommendation
1. `zenarch audit verify` (read only): runs `verify()` on the data home (or `--home`), prints `ok: <count> entries, head <seq>:<first 12 hex of hash>` and exits 0, or prints `broken: <day>.jsonl line <n>: <reason>` and exits 1. `--json` prints the result object. Exit 2 for usage errors.
2. `--head <seq>:<hash prefix>`: after the chain check, the entry with that `seq` must exist and its hash must start with the prefix (at least 12 hex). Fails with `cut or changed before seq <n>` otherwise.
3. The command never repairs or rewrites the log. A broken log stays as evidence; `append()` already refuses to extend a broken tail.

## Entity changes
None. The command reads files the core already writes.

## Security under the policy engine and rule 14
Read only, no network, no plugin involved. It reads only inside the data root through `resolveInside()`.

## Tests
- CLI on a fresh home: `ok: 0 entries`, exit 0.
- After 5 appends: exit 0 and the head printed.
- One byte changed in line 3 of a day file: exit 1, the day file and line 3 named (milestone test).
- A middle line deleted, two lines swapped, a torn tail: exit 1 each, with the reason.
- `--head` with the right head: exit 0; after the last 2 lines are cut: exit 1.

## Split
Rows P4-024 to P4-027 in [tasks/phase-4.md](../../tasks/phase-4.md).
