# P3-007: control state kept apart from the rebuildable index

Task [P3-007](../../tasks/phase-3.md), milestone M3-G. Status: design, written 15/12/2026 by the phase 3 cloud run.

## Problem
ZenArch keeps two kinds of data ([ENTITY-MODEL.md](../ENTITY-MODEL.md), section 7). The **index** (`index-db.ts`) is rebuildable from the append-only journal: deleting it loses nothing. The **control state** is what ZenArch or the human decided: tasks, assignments, locks, receipts, autonomy rules. It cannot be rebuilt from anything, so it must never live in the index, and a rebuild must never touch it. Today only small settings files exist (`assistant.json`, `launch.json`), each with its own read and write code. Phase 3 adds several growing record sets; they need one small, tested way to be stored.

## Options
| Option | Verdict |
|---|---|
| A. Tables in the SQLite index file | Refused: a rebuild deletes the index; one file would hold both kinds. |
| B. A second SQLite file, `control.db` | Works, but a broken file is hard to read or repair by hand, and a backup needs SQLite. |
| C. Plain files in `<home>/control/`: a JSON document for small state, an append-only JSONL log for growing records | **Recommended** |

## Recommendation
1. **Folder.** `<home>/control/`, mode `0700`, files `0600` (same as the key files). Nothing else writes there. The index rebuild never reads or writes this folder.
2. **Two primitives**, in a new `src/core/control.ts`:
   - `readDoc(home, name)` / `writeDoc(home, name, value)`: one JSON document with a `v` field, written with a temp file and a rename, so a crash leaves the old or the new file, never half of one. For small state (autonomy rules of P4-005, the lead cap of P3-009).
   - `appendRecord(home, log, record)` / `readRecords(home, log)`: one JSONL log per record set (`tasks.jsonl`, `locks.jsonl`, `receipts.jsonl`). Each line is `{ v: 1, seq, ts, source, op, id, data }`. `seq` grows by one; `source` is `{ kind: "human" | "agent" | "automation" | "device", id? }` (the sources of ENTITY-MODEL, section 3). Readers skip a torn last line and report it; a broken line in the middle is reported, never silently dropped.
3. **Fold, not edit.** The current state of a record set is a pure fold of its log (`foldTasks(records)` and so on). History comes for free, and the audit log keeps the who and why. No compaction in phase 3: at a few thousand lines a fold stays under a few milliseconds [TO VERIFY] by `node:test` timing on the board PC; compaction is a later task if a log grows past that.
4. **Names are fixed.** Document and log names are a closed list in the core (`/^[a-z][a-z0-9-]{0,31}$/`, resolved with `resolveInside`), so no request can pick a path.
5. **Export and backup** come with P4-007; this folder is the part of the home that must be in a backup.

## Entity changes
- New folder `<home>/control/` with `tasks.jsonl` (P3-001), `locks.jsonl` (P3-005), `receipts.jsonl` (P3-008) and documents such as `autonomy.json` (P4-005).
- No change to the journal, the index or the audit log. Every control write is also audited by the route or the core function that makes it.

## Security under the policy engine and rule 14
- Only core functions write the control state. A plugin never writes it directly: it emits a request on the bus, the policy engine decides, and the core writes the record (rule 14).
- Every record carries its source, so "the system never grants itself a permission" can be checked on the data.
- Files are owner-only. No secret is ever stored in control state (keys stay in their own files).

## Tests
- `writeDoc` then a simulated crash (temp file left) reads the old document; the temp file is cleaned.
- `appendRecord` gives growing `seq`; a torn last line is skipped and reported; a bad middle line is reported.
- A name outside the list or with `..` is refused.
- **Milestone M3-G:** fill the control logs, delete and rebuild the index, and find every control record unchanged (byte for byte).

## Split
Rows P3-010 to P3-012 in [tasks/phase-3.md](../../tasks/phase-3.md).
