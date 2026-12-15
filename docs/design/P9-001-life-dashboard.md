# P9-001: life dashboard, local only

Task [P9-001](../../tasks/phase-9.md), milestone M9-A. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q16 is answered A by the board's standing answer of 15/12/2026.

## Problem
"A day planned from ZenArch" needs the day's events, reminders, tasks and a mail count on one screen. Rule 4 forbids storing a password or a token, and rule 5 forbids sending anything off the PC. So ZenArch reads only what already sits on the PC, and never signs in to a mail or calendar service.

## Options (Q16)
| Option | Verdict |
|---|---|
| A. Files that already exist on the PC, and the connected agent tool's own connectors | **Recommended, taken** |
| B. A plugin that signs in with the user's credentials | Refused in this repository (rule 4); a community plugin may do it outside it |
| C. Calendar and reminders only | Kept as the fallback if mail files prove too varied |

## Recommendation
1. **Sources, picked by the human.** A control document `life.json`: `{ v: 1, calendars: [<folder>], mail: [<folder or file>] }`, at most 10 entries each. Human source only; each change is audited as `life.change` with the kind of source, never the path text. Nothing is read until the human adds a source.
2. **Calendar.** iCalendar files (`.ics`, RFC 5545) in a picked folder, not its subfolders. Read: `VEVENT` with `DTSTART`, `DTEND`, `SUMMARY`, `LOCATION`, `STATUS`. Times: UTC, a `TZID` that `Intl` knows, or floating local time. A `TZID` it does not know is read as local time and marked "time zone not read" [TO VERIFY: the zone names that common calendar apps write in exports]. `RRULE`: `FREQ=DAILY`, `WEEKLY` (with `BYDAY`) and `MONTHLY` (with one `BYMONTHDAY`), with `COUNT`, `UNTIL` and `INTERVAL`; any other rule shows the first time only, marked "repeats (rule not read)". Never a guess.
3. **Mail.** Headers only: `From`, `Subject`, `Date`, from `.eml` files (RFC 5322) in a picked folder, or one `mbox` file. Encoded words (RFC 2047) are decoded for UTF-8 and ISO-8859-1; others are shown as they are. A body is read only when the human opens one message, then dropped; it is never kept, indexed or logged.
4. **Agent tool connectors.** ZenArch calls none. An agent session that has a mail or calendar connector works through its own tool, under the policy engine like any other action; its results reach ZenArch as tasks or receipts.
5. **Reminders.** A reminder is a task with a time. A repeating one is a recurring template (P3-015). A one-off one adds a rule `{ once: "YYYY-MM-DDTHH:MM" }` to `recurrence.ts`: the scheduler creates the task once at that local time, then the template archives itself.
6. **Where data stays.** Read on request, with a 60-second memory cache. No copy in the journal, the index or the control state; only the source list is stored.
7. **Labels.** Calendar entries and mail headers are S2, mail bodies S3 (`sensitivity-rules.ts`). The send gate holds them for every destination whose ceiling is lower, so they reach no model or chat by default.

## Files and contracts
| File | Change |
|---|---|
| `src/core/ics.ts` (new) | pure `parseIcs(text) -> { events, skipped }`, `eventsOn(events, day, timeZone)` |
| `src/core/mail-headers.ts` (new) | pure `readHeaders(text)`, `decodeWords(value)`; `listMail(source, since)` reads at most 64 KiB per file |
| `src/core/life.ts` (new) | `readLife(home)`, `changeLife(home, source, change)`, pure `dayView(input)` |
| `src/core/recurrence.ts` | the `once` rule |
| `src/server/life-route.ts` (new) | `GET /api/life/day?date=`; `POST /api/life/sources` for the human, through `write.ts` |

## Limits
- At most 2,000 calendar files of 2 MiB each, and the 5,000 newest mail files by change time; past them the view says how many were skipped.
- A broken file is skipped and counted, never fatal.
- Paths are checked to be absolute folders or files; links that lead outside the picked folder are not followed.
- Read only: ZenArch never writes, moves or deletes a calendar or mail file.

## Tests
- `.ics` fixtures: UTC, `TZID`, floating, all-day, the four repeat rules, an unknown rule, a broken file.
- Mail fixtures: plain and encoded subjects, a missing `Date`, an `mbox` with three messages; the body is never in the result.
- An agent-source change of `life.json` is refused and writes nothing.
- The day view of a fixture day lists events, reminders and tasks, and the gate holds it for a chat destination.

## Split
P9-002 (calendar), P9-003 (mail headers), P9-004 (the `once` rule), P9-008 (sources), P9-009 (day route), then P9-005 (UI), P9-006 (test), P9-007 (docs).
