# Run log, phase 2 UI run

One line per task taken by the unattended cloud run (board brief of 15/12/2026): the network map fixes, the Needs-you tab and the risk level in the situation report. The board moved the attention rows to the run `alerts` and the lead and Daily Review rows to the run `lead-review` during the run (15/12/2026). State: merged, open (with the reason), blocked, or not taken (moved to another run).

| Task | PR | State | Result |
|---|---|---|---|
| P1-083 | [#392](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/392) | merged | Map glyphs grow up to 1.6x and names up to 4x at the fit zoom; tool names always show, other overlapping names are dropped, loudest first; seen in `zenarch demo` in English and Arabic, light and dark, at 1440 px and 390 px |
| P1-084 | [#401](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/401) | merged | Links bend about a sixth of their length, each to its own side, and trail when a node moves |
| P1-086 | [#406](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/406) | merged | Paths to a session that needs you (dashed) or is stuck take the alert colour; alerting nodes glow |
| P2-041 | [#412](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/412) | merged | Needs-you tab: list, longest wait first, and detail pane; risk place marked "not assessed yet". The link check failed once on a 504 from a page in the README, passed on its one re-run |
| P2-042 | [#417](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/417) | merged | Count in the tab title, on the phone tab and the bell |
| P2-043 | [#425](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/425) | merged | J/K or arrows move, A allows, D denies with a note; one press answers one request (checked in the audit log) |
| P2-044 | [#435](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/435) | merged | Phone: one card at a time, "i of n", Previous and Next (turned in Arabic), 44 px buttons |
| P2-072 | [#452](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/452) | merged | The situation report shows each pending decision's risk level, never the reason |
| P2-091 to P2-094 | - | not taken | Moved to the run `alerts` (board, 15/12/2026). This run had built them locally before the split; it opened no pull request for them |
| P2-061, P2-062, P2-064, P2-065, P2-081 to P2-083 | - | not taken | Moved to the run `lead-review` (board, 15/12/2026). Same: built locally before the split, no pull request |
| P3-062 | [#510](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/510) | merged | Receipt panel on Review and Done cards: the claim, then the proof (mark and word per line), then the effect and the undo to copy, never run. Moved from the run `phase-3` to this run by the board (15/12/2026) |

macOS: from #392 to #425 the macOS jobs were still queued at merge (not required, rule in `tasks/runs.md`); each pull request names them. No macOS job ran on the last runs of #435 and #452. #435 and #452 each had one conflict with `main` (milestone rows, and the report call in `src/server/source.ts`), merged with both sides kept.

The run ended on 15/12/2026 with every row it owned merged. The rows moved to other runs were built here before the split and never opened.
