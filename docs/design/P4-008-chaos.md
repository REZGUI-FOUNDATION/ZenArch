# P4-008: chaos and recovery tests

Task [P4-008](../../tasks/phase-4.md), milestone M4-H. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
ZenArch sits next to agents, never in front of them. A failure on either side must not take the other down. Milestone M4-H: ZenArch recovers from a network cut, a killed session and a corrupt index, and force-stopping ZenArch never stops an agent tool.

## Recommendation: one test per failure, no new runtime
Each test runs under `node:test` on the three CI systems, with a temp data home, fake data and no network beyond loopback.

| Failure | How the test makes it | What must hold |
|---|---|---|
| Corrupt index | Write garbage into the SQLite file, or delete it, then start the source | The index is rebuilt from the journal; the report is the same as before |
| Torn journal line | Append half a line, as a crash in the middle of a write would | The reader skips it and reports it; later lines are read |
| Agent company cut | A loopback fake gateway that stops answering mid-poll, then comes back | The agent rows say "unreachable" with the time, then recover; the server stays up |
| Killed session | Journal lines of a session that stops without its end hook | The row turns idle after the stale time, never "working" forever |
| ZenArch force-stopped | Start a fake agent tool the way the launcher does, then kill the ZenArch process (SIGKILL on POSIX, `taskkill /F` on Windows) | The fake tool is still alive and still writes its file |

## Findings to check first
- `src/core/launch.ts` spawns the terminal for a cockpit chat. Whether the child survives a SIGKILL of the server depends on `detached` and the process group [TO VERIFY by the test itself]. If it does not survive, the fix is part of the same task.
- The journal reader already skips torn lines (`src/core/journal.ts`); the test pins that.

## Security under the policy engine and rule 14
Tests only. Recovery never weakens a check: a corrupt audit log stays refused for appends.

## Split
Rows P4-052 to P4-056 in [tasks/phase-4.md](../../tasks/phase-4.md).
