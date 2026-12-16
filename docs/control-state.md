# Control state

ZenArch keeps two kinds of data in its home folder (`~/.zenarch`, or `ZENARCH_HOME`). See [ENTITY-MODEL.md](ENTITY-MODEL.md), section 7.

- **The index** (`index.db`) is rebuildable. ZenArch builds it from the append-only journal (`events/`); you may delete it at any time.
- **The control state** (`control/`) is what you or ZenArch decided: tasks, recurring tasks, and later locks, receipts and limits. Nothing can rebuild it, so it is kept apart from the index, and a rebuild never reads or writes it.

Design: [P3-007](design/P3-007-control-state.md). Code: `src/core/control.ts`.

## Files
Everything is in `control/`, a folder only you can open (`0700` on POSIX; files `0600`). No key or token is ever stored there.

| File | Kind | What it holds |
|---|---|---|
| `<name>.json` | document | Small state, written whole. |
| `<name>.jsonl` | record log | Growing state, one record per line, never edited in place. |

The names are fixed in the code. A request can never choose a file name or a path.

## Documents
A document is one JSON object with a `v` field (its format version). ZenArch writes it to `<name>.json.tmp`, flushes it to disk, then renames it over the old file. If the computer stops in the middle, you find the old document or the new one, never half of one. A missing document is read as "not set".

A document that is there but is **not one JSON object** is damaged, not empty (P4-064). Reading it fails with a plain reason, a save is refused, and the file is left exactly as it is, so what you set is not lost. There is no automatic repair: restore the file from a [backup](backup.md). A damaged `halt.json` counts as stopped, and Resume is refused until the file is restored. Damaged phone settings keep the phone access off.

## Record logs
Each line is one record:

```json
{"v":1,"seq":3,"ts":"2026-12-15T10:02:00.000Z","source":{"kind":"human"},"op":"task.move","id":"t-1a2b3c4d","data":{"status":"doing"}}
```

- `seq` grows by one per record.
- `source` says who asked: `human`, `agent`, `automation` or `device`, with an `id` when there is one.
- The current state is computed from the whole log (a "fold"). The history stays, and the audit log keeps who did what.
- A line cut short by a crash is skipped and reported. The next record starts on a new line.
- A broken line in the middle, or a `seq` that goes back, is skipped and reported, never silently dropped.

## What this guarantees, and what it does not
- **Guaranteed and tested:** deleting `index.db` and rebuilding it leaves every file in `control/` byte for byte the same (`test/control-rebuild.test.ts`, milestone M3-G).
- **Not a backup.** The control state is the part of the home that a backup must include. See [backup.md](backup.md) for backup, restore and forget.
- **Not a lock between computers.** One ZenArch process writes it. Do not share the home folder between two running ZenArch servers.
- **Edit by hand at your own risk.** The files are plain text on purpose, so you can read them. A hand edit that breaks a line is reported and skipped, not repaired.
