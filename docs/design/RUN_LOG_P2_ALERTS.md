# Run log, phase 2: the attention manager and two security findings

One line per task taken by the unattended cloud run `alerts` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board.

The run takes its rows with `node scripts/tasks.mjs next --run alerts`. P2-091 to P2-094 follow [P2-decisions.md](P2-decisions.md) section 6. P2-120 and P2-121 fix the findings [#332](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/332) and [#333](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/333).

| Task | PR | State | Result |
|---|---|---|---|
| P2-091 | #457 | merged | `src/core/attention.ts`: the board's five levels with each example kind, what each level does (sound, notification, silent, card, Activity), `adjust()` never lowers a security alert, `route()` lets only critical through in quiet hours, `alertsFromSitrep()` turns a report into alerts with a one-line "why now?" |
| P2-092, part 1 | #469 | merged | `src/core/quiet-hours.ts`: the settings in `control/quiet-hours.json` (off until set, local "HH:MM", past midnight allowed), the level that still passes (critical by default; critical always passes), `routeAt()` and `quietEnd()` for the digest; `/api/attention/quiet` GET and POST, human only, audited. Part 2: the Settings row and the hold in the browser alerts |
| P2-092, part 2 | #484 | merged | Settings row `QuietSetting.tsx`, `ui/src/lib/quiet.ts` (the same rule as the core, tested against it minute by minute), `useAlerts` holds Needs-you alerts in the hours and sends one digest notification when they end; the held count lives in the open tab only |
| P2-093 | #494 | merged | `ui/src/lib/why-now.ts`: one line per Needs-you entry (level, cause, wait), shown under "Why now?" in the Needs-you pane and at the end of the notification. Secrets written and the quota warning have no alert in the UI yet, so they have no line there; the core gives theirs (`alertsFromSitrep`) |
| P2-094 | #503 | merged | `test/quiet-hold.test.ts`: every level against every chosen level, in and out of the hours and with them off; a night report where only the secret written passes; the browser holds three alerts and sends one digest at 07:00. Closes milestone M2-I |
| P2-120 | (this PR) | open | `src/core/home-acl.ts`: `icacls /save` gives the ACL as SDDL and `whoami /user` the user's SID; allow entries that can read, for a SID other than the user, SYSTEM, Administrators, OWNER RIGHTS or CREATOR OWNER, give a warning in `zenarch doctor`. Never changes the ACL. A Windows-only test grants Everyone read on a test folder by SID and sees it. Closes #332 |
