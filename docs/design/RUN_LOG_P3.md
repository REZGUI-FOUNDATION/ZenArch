# Run log, phase 3 night run

One line per task taken by the unattended cloud run (board brief of 15/12/2026). State: merged, open (with the reason) or skipped.

| Task | PR | State | Result |
|---|---|---|---|
| P1-095 | #272 | merged | Server routes for the saved local gateways: list, add, edit, test, remove, use; each key only to its own gateway; audited |
| P1-096 | #275 | merged | Local model card lists the saved gateways with add, edit, test, remove; seen in `zenarch demo` (English only) |
| P1-097 | #278 | merged | Model picker: one source per saved gateway with its own models; one click makes it active; seen in `zenarch demo` (English only) |
| P1-098 | #280 | merged | `docs/local-model.md`: several saved gateways, key files, audit actions; fixed the stale "no system prompt" line; P1-035 closed |
| P3-001, P3-007 | #281 | merged | Design notes; rows P3-010 to P3-022; board questions Q2 and Q3 |
| P3-010 | #283 | merged | `src/core/control.ts`: documents with temp file + rename, record logs with seq and source, torn lines reported |
| P3-011, P3-012 | #285 | merged | Milestone M3-G test (index rebuild leaves `control/` byte for byte the same) and `docs/control-state.md` |
| P3-013 | #287 | merged | `src/core/tasks.ts`: task records in `control/tasks.jsonl`, seven statuses, pure fold with problems reported |
| P3-014 | #288 | merged | `src/core/recurrence.ts`: day/week/month rule at a local time, pure `nextRun`, daylight-saving tests |
| P3-002, P3-003 | #290 | merged | Design notes; rows P3-023 to P3-038 (four blocked on the policy engine P2-032); board questions Q4 and Q5 |
| P3-015 | #292 | merged | `src/core/recurring.ts`: templates, a minute tick that creates each due task once; missed runs skipped and counted until board Q2; wired in `serve.ts` |
| P3-016 | #295 | merged | Milestone M3-A test on a fake clock: a daily and a weekly task over 7 days with a stop in the middle, each run once |
| P3-018, P3-022 | #297 | merged (CodeQL flagged a regex in the test; fixed in the PR) | `/api/tasks` read and write routes (human source, audited, project by index) and `docs/tasks.md` |
| P3-004, P3-005, P3-006 | #299 | merged | Design notes; rows P3-039 to P3-056; board questions Q6 and Q7 |
| P3-008, P3-009 | #301 | merged | Design notes; rows P3-057 to P3-068; board questions Q8 and Q9; every phase 3 design row is now done |
| P3-023, P3-024, P3-026 | #303 | merged | `src/core/register.ts`: one pure register of sessions and company agents, heartbeat from the last signal, queue from the task fold |
| P3-030, P3-031 | #305 | merged (main had moved; merged origin/main, AGENTS.md conflict resolved by hand) | `src/core/brief.ts` (pure brief, goal quoted line by line) and `src/core/delegations.ts` (control log `delegations`, one level: a running lead cannot delegate again) |
| P3-045 | #364 | merged | `src/sensors/locks.mjs`: zero-dependency lock files with a 10-minute lease; a complete temp file is linked in so two takers cannot both win; a race test with 8 processes |
| P3-046, P3-047, P3-050 | #365 | merged | `src/sensors/lock.mjs` PreToolUse and SessionEnd hook, fails open; milestone M3-E test; `docs/locks.md`; not installed (Q7) |
| P3-027 | #367 | merged | `GET /api/agents` and MCP read tool `zenarch_agents`: register rows with heartbeat and queue length, project name only |
| P3-028 | #370 | merged | Agents tab rows: heartbeat word and dot, queue column; seen in `zenarch demo` in English and Arabic (demo agents have no heartbeat time, so the dots were not seen) |
| P3-029 | #371 | merged | `docs/agent-register.md` |
| P3-051 | #372 | merged | `src/core/steps.ts` (pure) and `openStep` / `answerStep` in `tasks.ts`: an open step puts the task in waiting; only a human record closes it |
| P3-052, P3-055 | #373 | merged (Windows test job flaked once in the P3-045 race test; re-run passed) | `POST /api/tasks/step` and `/api/tasks/step/answer` (human source, audited without text); milestone M3-F tests labelled in `test/steps.test.ts` |
| P3-045 (fix) | #374 | merged (all CI green, Windows included) | `locks.mjs`: EPERM, EBUSY and EACCES from another process count as busy and are retried, never thrown; the race test flaked once on Windows in #373 |
| P3-057 | #376 | merged | `src/core/receipts.ts`: control log `receipts`, claim and proof apart, a record from any source but ZenArch is a problem |
| P3-058 | #377 | merged | `src/core/proof.ts`: proof from the journal (edits that succeeded, Bash ok or failed) for one session in a time window; paths relative to the project |
| P3-059, P3-061 | #378 | merged | Done gate in `moveTask`: no proof receipt, a non-human done is refused and audited (`task.done.refused`, milestone M3-H); the human may close it, labelled `noEvidence` for good (board answer Q8) |
| P3-060 | #380 | merged | `src/core/undo.ts`: effect line and undo line (git revert of a range, git restore of edited files, POSIX-quoted, or none), shown and never run |
| P3-063 | #381 | merged | `docs/receipts.md` |
| P3-017 | #383 | merged | One catch-up run at start (board answer Q2): `tick(..., { catchUp })`, set on the first pass of `startRecurring` only |
| P3-048 | #385 | merged | `zenarch setup` adds the lock hook (PreToolUse on Edit, Write and NotebookEdit, sync, and SessionEnd), keeps it apart from the observer, and removes it on `--remove` (board answer Q7) |
| P3-025 | #388 | merged | `src/core/leads.ts` (control document `leads.json`, human only) and `POST /api/agents/lead` (audited); register rows show `mayLead` (board answer Q4); milestone M3-B done |
| P3-064 | #393 | merged | `src/core/limits.ts`: lead cap in `control/limits.json` (1 until measured), human only; `leadSlots` gives the free slots from running delegations |
| P3-065 | #400 | merged | `scripts/measure-leads.mjs`: memory and CPU of the ZenArch server and each interactive session once a second, from the process list only; peaks and worst free memory at the end |
| P3-068 | #415 | merged | Settings row "Leads at once": the lead cap, running and free slots; `GET` and `POST /api/agents/limits`, each change audited as `limits.change` |
| P3-019 | #422 | merged | Tasks tab: Kanban with six columns, cancelled hidden, a "Move to" menu per card (board answer Q3); in the Operations room and Headquarters (Q10, standing answer) |
| P3-020 | #430 | merged | Tasks tab: a Board / Calendar switch; the month view lists the coming runs of recurring tasks (`GET /api/tasks/calendar`, computed, never stored) and the tasks created each day |
| P3-049 | #439 | merged | Sessions tab: locked files per session, with a Release button (asks first); `GET /api/locks` sends names only, `POST /api/locks/release` is audited as `lock.release`; milestone M3-E done |
| P3-053 | #448 | merged | Needs you: each open human step is a "Your step" card with Done (note) and Can't do (reason); only the local UI gets the steps; the live stream also follows the control folder |
| P3-056 | #454 | merged | `docs/human-executor.md`: a human step, who opens one, the "Your step" card, the answer, what is kept and who sees it, what is not built yet |
| P3-062 | #498 | merged | Tasks tab: a Receipts fold on cards in review or done: the claim, then the proof, then the effect and the undo line (`GET /api/tasks/receipts`); milestone M3-H done |
| P3-021, P3-066, P3-067 | - | blocked | Need the board PC or a dual-core 8 GB laptop: the 7-day recurring run (M3-A), the lead measurements, then the default lead cap from them (Q9) |
| P3-037 | - | blocked | Live check of 5 real tasks (M3-C) on the board PC; waits for the `orders` run (P3-032 to P3-036) |
