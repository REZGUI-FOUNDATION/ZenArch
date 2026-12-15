# P4-002: plugin check, sha256 lock, pinned versions and rollback

Task [P4-002](../../tasks/phase-4.md), milestone M4-B. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
ZenArch loads a plugin from a local folder (`src/core/loader.ts`). Nothing records what that folder held when the user trusted it, so a changed file goes unseen. The manifest has an optional `sha256` but nothing computes or checks it. Milestone M4-B is done when a changed plugin file is detected and rollback works.

## Options
| Option | What it proves | Verdict |
|---|---|---|
| A. One sha256 in the manifest, written by the author | Nothing: the author can change both | Keep as a hint only |
| B. A lock file in the ZenArch home: a tree hash per plugin, written when the user accepts the plugin | Any change after acceptance | **Recommended** |
| C. Signed plugins | Who published it | Later, with the public registry (phase 8) |

## Recommendation
1. **Tree hash** (pure): list every file under the plugin folder, sorted, with `/` separators; skip nothing but `.git/`. Hash each file with sha256, then hash the lines `<path>\0<file hash>\n`. Symlinks are refused, not followed.
2. **Lock file** `<home>/control/plugin-lock.json` (owner-only control state, P3-007; first planned as `<home>/plugins/lock.json`): per plugin its name, version, folder, tree hash, license and the time it was accepted. Written only by `zenarch plugins accept <folder>`, after the user saw the check report. Every write is audited.
3. **Check report** (`zenarch plugins check <folder>`, read only), each line pass, warn or fail:
   - manifest valid (existing zod schema);
   - tree hash equals the lock (fail when it differs, "new" when not locked yet);
   - dependencies pinned: every version in `dependencies` and `optionalDependencies` is an exact version, no `^`, `~`, `*`, range, tag, git or URL (fail);
   - no install scripts: `preinstall`, `install`, `postinstall`, `prepare` are refused (fail);
   - license: the SPDX id in `package.json` (allowed list: board question Q2);
   - secrets: the existing scanner (`src/sensors/secrets.mjs`) over the text files (fail on a hit);
   - declared permissions, listed plainly, so the user sees what they accept.
4. **Load gate**: the loader refuses a plugin whose tree hash differs from its lock line, and audits `plugin.check.mismatch`. Bundled plugins (inside the ZenArch package) are trusted by the package itself and skip the lock.
5. **Rollback**: `accept` keeps a copy of the accepted folder under `<home>/plugins/accepted/<name>-<hash>/` and the lock line it replaces as `previous`. `zenarch plugins rollback <name> --yes` checks the previous copy's tree hash and points the lock back at that copy; the user's own folder is never touched. Audited. One previous version is kept per plugin, so the disk stays small.

## Entity changes
- New file `<home>/control/plugin-lock.json` (control state: never rebuilt from the journal, included in backups, P4-007).
- Audit actions: `plugin.accept`, `plugin.check.mismatch`, `plugin.rollback`.

## Security under the policy engine and rule 14
- `check` is read only and sends nothing off the PC: no registry lookup, no network (rule 5).
- `accept` and `rollback` are actions: they pass the policy engine (level L2, the human confirms) once P2-032 exists; until then they need `--yes` on the command line, like `zenarch setup`.

## Tests
- Tree hash: stable across file order; one changed byte changes it; a symlink is refused.
- Pins: `1.2.3` passes; `^1.2.3`, `~1`, `*`, `latest`, `git+https://...` fail.
- Install scripts: a `postinstall` fails the check.
- Load gate: change one file after accept, the loader refuses (milestone test). Rollback restores the earlier hash.

## Split
Rows P4-017 to P4-023 in [tasks/phase-4.md](../../tasks/phase-4.md).
