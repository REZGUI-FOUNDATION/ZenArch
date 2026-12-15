# Run log, phase 2: the lead and the Daily Review

One line per task taken by the unattended cloud run `lead-review` (board brief of 15/12/2026). State: merged, open (with the reason) or waits for the board.

The run takes its rows with `node scripts/tasks.mjs next --run lead-review`. It follows [P2-decisions.md](P2-decisions.md) sections 3, 4 and 5. The lead is an interactive session only (AGENTS.md rule 4).

| Task | PR | State | Result |
|---|---|---|---|
| P2-061 | (this PR) | open | `src/core/wake-brief.ts`: `wakeBrief()` turns a situation report and the wake reason into one page of Markdown (question, what changed, what waits for the human, what broke, quota); an empty section says so; the question is quoted |
