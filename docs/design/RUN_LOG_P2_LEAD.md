# Run log, phase 2: the lead and the Daily Review

One line per task taken by the unattended cloud run `lead-review` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board.

The run takes its rows with `node scripts/tasks.mjs next --run lead-review`. It follows [P2-decisions.md](P2-decisions.md) sections 3, 4 and 5. The lead is an interactive session only (AGENTS.md rule 4).

| Task | PR | State | Result |
|---|---|---|---|
| P2-061 | #428 | merged | `src/core/wake-brief.ts`: `wakeBrief()` turns a situation report and the wake reason into one page of Markdown (question, what changed, what waits for the human, what broke, quota); an empty section says so; the question is quoted |
| P2-062, part 1 | #437 | merged | `src/core/wake.ts`: the board's limits (one automatic wake per 30 minutes unless critical, none at 90 % of the 5-hour limit, the human always), the brief saved in `<home>/briefs/`, a channel message to a live session the human marked as lead, else a prompt for the launch; each wake and each refusal audited. `launch.ts` takes a first message as `claude "query"` ([CLI reference](https://code.claude.com/docs/en/cli-reference), read 15/12/2026); with the channel flags on a real PC [TO VERIFY]. Part 2: the route |
| P2-062, part 2 | #444 | merged | `POST /api/lead/wake` (`src/server/lead-route.ts`): the human wakes the lead; the brief covers the time since the last wake; a live marked lead gets a channel message, else a visible terminal opens in a saved folder (an index, never a path) with the brief as the first message. With no live lead, a missing folder or terminal is refused before anything is written |
| P2-064 | #460 | merged | `src/core/hand-over.ts`: `shouldReplace()` (60 % of the context window by default, a setting; never while the lead waits for the human; never with no percentage), `handOverBrief()` (the wake brief plus the goal, decisions taken, open steps and files in use), `handOverFacts()` from the delegations, tasks, audit log and file locks, `writeHandOver()` into `<home>/briefs/`. `src/core/audit-read.ts` reads audit entries in a window |
| P2-065 | #463 | merged | `test/hand-over-exit.test.ts`: on a data home with two leads, the rule and the hand-over brief carry only the old lead's goal, decision, open step and locked file. `docs/lead.md` |
| P2-081 | #468 | merged | `src/core/daily-review.ts`: the five sections of the Daily Review (what waits, what was done, what did not go well, your decisions, the quota) from the situation report and the audit log, for yesterday and today so far in local time; structured items for the cockpit and an English Markdown. The line builders of `wake-brief.ts` are shared |
| P2-083 | (this PR) | open | `GET /api/review` builds the Daily Review; the first request of a local day saves it owner-only as `<home>/reviews/<day>.md` and later ones never overwrite it (`src/core/review-store.ts`) |
