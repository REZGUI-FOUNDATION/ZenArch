# P8-001: Second Brain, Markdown memory with a source on every fact

Task [P8-001](../../tasks/phase-8.md), milestone M8-A. Status: design, written 15/12/2026 by the phase 8 cloud run. Board question: [Q11](BOARD_QUESTIONS_P6_P10.md).

## Problem
ZenArch keeps events (journal), decisions (control state) and proof (audit, receipts), but no memory a person can read and edit. Milestone M8-A asks for Markdown notes an Obsidian vault can open, a graph, a source on every fact, and undo. ZenArch ships no model: it never writes a note on its own judgment.

## Where notes live (Q11)
Recommended A, taken by the board's standing answer: a folder the user picks, for example an existing vault.
- ZenArch writes only under `<folder>/ZenArch/`. It reads the rest of the folder only when the human asks (one search or one note).
- Until a folder is picked, the Second Brain is off and nothing is written.
- The folder path is a control document, `<home>/control/memory.json` (`{ v: 1, folder }`), changed only by the human source, audited.

## Note format
Plain Markdown with front matter, so other editors open it unchanged. We keep three features: front matter of flat keys, `[[wiki links]]` and `#tags`. [TO VERIFY] in Obsidian's own help pages, read when P8-003 is built: that "Properties" are YAML front matter and that `[[name]]` and `#tag` are read as written here. Nothing else from any editor's plugins.

```markdown
---
zenarch: 1
id: n-1a2b3c4d
title: Deploy of project A
updated: 2026-12-15T10:00:00.000Z
author: agent:session-42
sources:
  - audit:1203
  - receipt:r-9f8e7d6c
---
## Facts
- The deploy needs a VPN [src:1]
- The last deploy was undone with git [src:2]

## Notes
Free text. Links to [[Project A]]. #deploy
```

- `author` is `human`, `agent:<id>`, `automation:<id>` (the source of ENTITY-MODEL section 3).
- A source is `journal:<record id>`, `audit:<seq>`, `receipt:<id>`, `human:<time>` (the human said so) or `https://...`.
- A **fact** is a list item under `## Facts`. It ends with one or more `[src:n]`, where `n` is a 1-based index into `sources`. Free text under other headings is a note, not a fact.
- Front matter is read by our own small parser: flat keys, strings, numbers and lists of strings only. No YAML dependency (rule 3); anything else is refused, not guessed.

## Rules
1. **No source, no fact** (P8-004, pure): a fact with no `[src:n]`, an index out of range, or a source of an unknown kind refuses the whole write. The check returns each bad line.
2. **A source must exist** (P8-004): `audit:<seq>` within the log, `receipt:<id>` and `journal:<id>` found; a web address is kept as written and labelled "not checked".
3. **Every write is an action** (P8-005): `memory.write` and `memory.undo` through `requestAction` (P3-040), level L1 in the memory folder. An agent writes only this way; the human's edits in their own editor are theirs and are never blocked.
4. **Never overwrite a human edit.** Each write stores the sha256 of what ZenArch wrote. If the file on disk differs, the write is refused and a card shows both texts.
5. **Undo** (P8-006): before a write, the old text is copied to `<home>/memory-history/<note id>/<audit seq>.md` (owner-only). The audit entry holds the hashes before and after. Undo restores the copy if the file still has the "after" hash; otherwise it refuses and shows why. Undo is itself an audited `memory.undo`.
6. **The graph** (P8-008) comes from the rebuildable index: one link per `[[wiki link]]` and per source, added to the links table of ENTITY-MODEL section 5. Delete the index and it is rebuilt from the folder.

## Limits
- First limits, tuned in the tests: a note up to 256 KiB, 200 facts per note, 20 sources per note. A larger note is refused, not cut.
- Only `.md` files under `<folder>/ZenArch/` are indexed by default.
- Notes are labelled S2 by default for the send gate (P4-028): nothing from them leaves the PC unless the gate allows it.

## Files
| File | Role | Row |
|---|---|---|
| `src/core/memory-note.ts` | parse and print a note, front matter subset (pure) | P8-003 |
| `src/core/memory-store.ts` | the folder setting, read and write under `ZenArch/`, the hash guard | P8-003 |
| `src/core/memory-facts.ts` | the source check (pure; the caller passes the lookups) | P8-004 |
| `src/core/memory-actions.ts` | `memory.write`, `memory.undo` handlers for `requestAction` | P8-005, P8-006 |

## Tests
- Parse and print round-trip; unknown front matter shapes refused.
- A fact with no source, a bad index or an unknown kind is refused (P8-004).
- A file changed outside ZenArch is never overwritten.
- Undo restores the earlier text; undo after a human edit refuses (P8-009).

## Split
P8-003 may pass 200 lines: if so, the pure format (`memory-note.ts`) lands first as its own row, the store second. The other rows stand as written.
