# P4-007: backup, restore and "forget this"

Task [P4-007](../../tasks/phase-4.md), milestone M4-G. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
Everything ZenArch keeps is in the data home (`~/.zenarch` or `ZENARCH_HOME`): the journal (`events/`), the audit log (`audit/`), settings, decisions, uploads, and the SQLite index, which is rebuildable. There is no way to back it up, bring it back, or remove one session's data on request. Milestone M4-G: a restore brings back the same state; forgotten data is gone.

## Options for the backup format
| Option | Verdict |
|---|---|
| A. A tar or zip file | Needs a dependency or our own archive writer; harder to inspect. |
| B. A plain folder copy plus `backup.json`: the version, the time, and the sha256 of every file | No dependency, easy to check by hand. **Recommended.** |
| C. Copy the SQLite file too | Not needed: the index is rebuilt from the journal. |

## Recommendation
### Backup and restore
1. `zenarch backup <folder>` copies the data home into a new folder `zenarch-backup-<UTC time>/`, skips the index, temp files, the gateway keys (`*.key`, they stay only in the home: rule 4) and the server's running state and token (`server.json`, `auth-token`), and writes `backup.json` last. Owner-only modes. Read only for the home.
2. `zenarch restore <backup folder> --yes` checks every sha256 first and refuses on any mismatch; refuses while ZenArch is running (the server file); moves the current home to `<home>.before-restore-<time>` (never deleted by ZenArch); copies the backup in; the index rebuilds at the next start. The restore is the first entry of a new audit day file, and the restored chain must verify.
3. No backup ever leaves the PC on its own: the user picks the folder.

### Forget this
1. "Forget this session": removes the session's lines from the journal day files (each file rewritten to a temp file, then renamed), its uploads and decision files, then rebuilds the index.
2. The audit log is not rewritten: the hash chain must stay valid. Audit entries name sessions and actions, never content, so they stay; the forget itself is audited (`forget.session` with the session id and counts of what was removed).
3. Forget is an action of kind `change-security-settings`-level care: the human confirms it (L2); never from an agent.

## Entity changes
`backup.json` format v1; audit actions `backup.create`, `backup.restore`, `forget.session`.

## Security under the policy engine and rule 14
All three are core actions started by the human (CLI with `--yes`, or a write route with the token and confirmation). No plugin can call them. Nothing is sent off the PC.

## Tests
- Backup then restore into a new home: the situation report is the same and the audit verifies (milestone).
- A changed byte in the backup: restore refuses and changes nothing.
- Forget: the session's lines, uploads and decision files are gone, other sessions untouched, the index has no row for it, the audit still verifies (milestone).

## Split
Rows P4-046 to P4-051 in [tasks/phase-4.md](../../tasks/phase-4.md).
