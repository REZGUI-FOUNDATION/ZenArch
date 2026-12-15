# Run log, phase 2: the attention manager and two security findings

One line per task taken by the unattended cloud run `alerts` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board.

The run takes its rows with `node scripts/tasks.mjs next --run alerts`. P2-091 to P2-094 follow [P2-decisions.md](P2-decisions.md) section 6. P2-120 and P2-121 fix the findings [#332](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/332) and [#333](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/333).

| Task | PR | State | Result |
|---|---|---|---|
| P2-091 | (this PR) | open | `src/core/attention.ts`: the board's five levels with each example kind, what each level does (sound, notification, silent, card, Activity), `adjust()` never lowers a security alert, `route()` lets only critical through in quiet hours, `alertsFromSitrep()` turns a report into alerts with a one-line "why now?" |
