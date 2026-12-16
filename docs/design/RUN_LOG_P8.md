# Run log: phase 8

One line per task of the phase 8 cloud run (`phase-8` in [tasks/runs.md](../../tasks/runs.md)): ID, pull request, state, result. Newest last.

| Task | PR | State | Result |
|---|---|---|---|
| P8-001 | [#403](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/403) | merged | Design note for the Second Brain; board Q11 answered A by the standing answer; P8-003 and P8-004 ready |
| P8-002 | [#424](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/424) | merged | Design note for self-learning by rules; board Q12 answered A; P8-007 ready; new row P8-011; M8-A build rows left design (P8-005, P8-006, P8-008 to P8-010) |
| P8-020 | [#434](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/434) | merged | Design note for the Radar; board Q13 answered A; P8-021 to P8-025 ready; new row P8-026 (`fetchListed`) |
| P8-040 | [#442](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/442) | merged | Design note for the plugin registry; board Q14 answered A (the repository itself stays with the board); P8-042 to P8-048 ready; new row P8-050 (tar reader) |
| P8-041 | [#447](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/447) | merged | Design note for the plugin SDK v1, contract versioning and declarative cards; board Q15 answered A; P8-045, P8-046, P8-049 ready; new row P8-051 (card UI) |
| P8-060 | [#453](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/453) | merged | Design note for profiles and domain packs; new board question Q26 (ready-made profiles) answered A; P8-062 to P8-064 ready; new row P8-069 (apply through actions) |
| P8-061 | [#473](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/473) | merged | Design note for the onboarding wizard; P8-065 to P8-067 ready; new row P8-068 (answers to a profile); all design rows of the run done |
| P8-003 | [#481](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/481) | merged | Note format with our own front matter reader and printer; 5 tests; the store split into the new row P8-012 |
| P8-004 | [#526](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/526) | merged | Fact check: no source, no fact; sources checked by kind and by lookups; 6 tests |
| P8-012 | [#532](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/532) | merged | Memory folder set by the human only, notes written only under ZenArch/, never over a human edit; 5 tests |
| P8-007 | [#540](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/540) | merged | Proposals R1 to R3 by plain rules, per kind and project, with the never-list; the control log `proposals` (dismiss, accept with its inverse, undo); 7 tests |
| P8-042 | [#546](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/546) | merged | Registry index reader: strict entries, four sectors, the badges; a bad entry is refused with its reason, the others load; 5 tests |
| P8-026 | [#550](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/550) | merged | `fetchListed`: host list checked before each request and redirect, HTTPS only (loopback HTTP), size, time and redirect caps, no cookie; 4 tests |
| P8-044 | [#554](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/554) | merged | Badges read from the index: who sets each, official needs MIT, the newest version shows its own badge, counts from the index never from use; 3 tests |
| P8-050 | [#558](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/558) | merged | Our own gzipped tar reader: plain files and folders only, links, absolute paths and `..` refuse the whole archive, size and count caps; 3 tests |
| P8-062 | [#562](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/562) | merged | Profile format and check: strict shape, floors kept, spend and security changes never allowed, no field for deny lists, hooks, keys or godmode, secret scan; 6 tests |
| P8-063 | [#566](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/566) | merged | Profile diff: one shown line per change, kind-wide autonomy only, plugins never applied; the undo snapshot keeps only the parts changed; 4 tests |
