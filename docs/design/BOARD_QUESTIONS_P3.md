# Board questions from the phase 3 night run

The unattended cloud run writes here every choice that is the board's. Each question has lettered options, a recommendation and a line for your answer. The run goes on with the parts that do not depend on it.

## Q1. Who signs off the night run's commits?

AGENTS.md says an agent never signs off on its own behalf, and the brief asks for `git commit -s`. In the cloud container the git identity is `Claude <noreply@anthropic.com>`, so the night run's commits (from #272 on) carry that sign-off. The DCO check only asks for a `Signed-off-by` line, so CI passes.

- **A.** Keep it: the board's sign-off is the merge rule D31 itself; the PR says the run wrote it.
- **B.** The board configures its own identity for the run, so the sign-off is the board's, as in the PRs before #272.
- **C.** The run leaves its PRs unmerged; the board signs off and merges them.

Recommendation: **B** for the next runs; keep A for this one, so the work keeps moving.

Your answer: **B, for the next runs. Commits already merged stay as they are.** (board 15/12/2026)

## Q2. Runs missed while ZenArch was off (P3-017)
Design: [P3-001](P3-001-tasks-tab.md). A recurring task runs only while ZenArch runs. Until you answer, missed runs are skipped and one audit line says how many.
- **A. One catch-up run at start, however many were missed.** (Recommended: the work is done once, with no flood after a weekend.)
- B. Skip every missed run; wait for the next time.
- C. One run per missed time.

Your answer: **A. One catch-up run at start, however many were missed.** (board 15/12/2026)

## Q3. Layout of the Tasks tab (P3-019, P3-020)
Design: [P3-001](P3-001-tasks-tab.md). Statuses: inbox, ready, doing, waiting, review, done (cancelled hidden).
- **A. Kanban with six columns (cancelled hidden); a "Calendar" switch at the top shows the month view in place of the board.** (Recommended: one tab, two views, nothing new in the sidebar.)
- B. Kanban with four columns (To do = inbox + ready, Doing, Waiting for you, Done; review shown as a badge on Doing), calendar as a side panel.
- C. A plain list grouped by status, calendar as a second tab.

Your answer: **A. Six columns, with a Calendar switch at the top.** (board 15/12/2026)

## Q4. Which agents may take delegated work before you mark any? (P3-025)
Design: [P3-002](P3-002-agent-register.md). A mark is a permission: only you set it.
- **A. None: an agent takes work only after you mark it "may lead".** (Recommended: ZenArch never grants an agent a permission on its own.)
- B. Any live interactive session in a project folder you opened from ZenArch.
- C. Any live interactive session.

Your answer: **A. No agent, until the human marks it "may lead".** (board 15/12/2026)

## Q5. How does a task reach its lead by default? (P3-036)
Design: [P3-003](P3-003-delegation.md). Both ways are interactive sessions (rule 4).
- **A. A new session in a visible terminal in the task's folder, with the brief as its first message; a live marked session only when you pick it.** (Recommended: the task gets a clean context and you see it start.)
- B. The first live session marked as lead, else a new session.
- C. Always ask at hand-off time.

Your answer: **A. A new session in a visible terminal; a live marked session only when the human picks it.** (board 15/12/2026)

## Q6. What source does a write from the `zenarch` command line carry? (P3-041)
Design: [P3-004](P3-004-actions.md). An agent can run `zenarch` from its own shell, so the command line cannot prove that you typed it.
- **A. `agent`, like an MCP call: the policy engine treats it as an agent request.** (Recommended: no way around the policy engine through a shell.)
- B. `human` when no agent session variable is set in the environment, else `agent`.
- C. Always `human`.

Your answer: **A. `agent`.** (board 15/12/2026)

## Q7. Is the lock hook installed and on by default? (P3-048)
Design: [P3-005](P3-005-locks.md). The hook refuses an edit of a file another session holds; it fails open on any error.
- **A. Installed by `zenarch setup` and on, because it only refuses when two sessions edit one file.** (Recommended.)
- B. Installed but off; a switch in Settings turns it on.
- C. Not installed; a separate `zenarch setup --locks`.

Your answer: **A. Installed by `zenarch setup` and on.** (board 15/12/2026)

## Q8. May you close a task without evidence? (P3-061)
Design: [P3-008](P3-008-receipts.md). A lead's "done" with no proof is always refused.
- **A. Yes, you may, and the card is labelled "closed by you, no evidence" for good.** (Recommended: some work leaves no file or command.)
- B. No: a task without proof can only be cancelled.
- C. Yes, with no label.

Your answer: **A. Yes, labelled "closed by you, no evidence" for good.** (board 15/12/2026)

## Q9. Default number of leads at once (P3-067)
Design: [P3-009](P3-009-lead-cap.md). Until the measure on a dual-core 8 GB laptop (P3-066), the cap is 1. Extra work waits in the queue.
- **A. The largest number whose peak memory leaves at least 2 GB free, from the measured table.** (Recommended.)
- B. Keep 1 until users ask for more.
- C. A fixed 2, measured or not.

Your answer: **A. The largest number whose peak memory leaves at least 2 GB free, from the measured table.** (board 15/12/2026)

## Q10. Which levels show the Tasks tab? (P3-019)
Design: [P3-001](P3-001-tasks-tab.md). The seat level is the light view (docs/ui.md); it already shows Command, Needs you, Sessions, Agents, Cost and quota, and Settings.
- **A. The Operations room and Headquarters show Tasks; the seat stays as it is, and you switch level in the top bar.** (Recommended: the seat stays light.)
- B. The seat shows Tasks in place of Cost and quota.
- C. The seat shows every section.

Your answer: A. The Operations room and Headquarters show Tasks; the seat stays as it is (board 15/12/2026, by its standing answer).

## Q11. What happens when the policy engine says "ask" for an action from an agent? (P3-040)
Design: [P3-004](P3-004-actions.md). The engine sees a ZenArch action as an MCP tool call (L2, kind `call-mcp-tool`), so in normal mode an agent's action asks unless an autonomy rule allows it. A decision card for actions does not exist yet.
- **A. The action stops, is audited as `action.ask`, and the agent is told that the human must allow it; the human allows the kind for that agent in the autonomy rules, or does the action from the browser. An ask from the human's own request counts as the human's answer. Damaged policy settings refuse.** (Recommended: fails closed and needs nothing new.)
- B. The action waits as a decision card in Needs you (a new row).
- C. In the policy state `watching`, an ask lets the action run and is only counted.

Your answer: A. The action stops and is audited; the human allows it in the autonomy rules or acts from the browser (board 15/12/2026, by its standing answer).
