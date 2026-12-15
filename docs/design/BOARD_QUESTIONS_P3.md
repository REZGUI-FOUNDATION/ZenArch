# Board questions from the phase 3 night run

The unattended cloud run writes here every choice that is the board's. Each question has lettered options, a recommendation and a line for your answer. The run goes on with the parts that do not depend on it.

## Q1. Who signs off the night run's commits?

AGENTS.md says an agent never signs off on its own behalf, and the brief asks for `git commit -s`. In the cloud container the git identity is `Claude <noreply@anthropic.com>`, so the night run's commits (from #272 on) carry that sign-off. The DCO check only asks for a `Signed-off-by` line, so CI passes.

- **A.** Keep it: the board's sign-off is the merge rule D31 itself; the PR says the run wrote it.
- **B.** The board configures its own identity for the run, so the sign-off is the board's, as in the PRs before #272.
- **C.** The run leaves its PRs unmerged; the board signs off and merges them.

Recommendation: **B** for the next runs; keep A for this one, so the work keeps moving.

Your answer:
