# Board questions: phases 4 and 5

Questions the phase 4 and 5 cloud run cannot answer alone: defaults that change user behaviour, permission policy, anything that could send data off the PC. Each has lettered options and a recommendation. Write your letter (or your own answer) on the `Your answer:` line; the rows marked `board` in [tasks/later.md](../../tasks/later.md) wait for it. The run goes on with everything that does not depend on an answer.

## Q1. Which plugins run in their own process by default? (P4-015)
Design: [P4-001](P4-001-plugin-isolation.md). Each isolated plugin costs one Node process.
- **A. Only plugins from outside the ZenArch package (third-party).** Bundled plugins stay in the core's process. (Recommended: same safety where the risk is, no extra memory for the bundle.)
- B. Every plugin, bundled ones too. Safest, costs one process per plugin on a weak laptop.
- C. None by default; the user opts in per plugin.

Your answer:

## Q2. Which licenses may a third-party plugin have? (P4-019)
Design: [P4-002](P4-002-plugin-check.md). The check reads the SPDX id in the plugin's `package.json`.
- **A. Warn on anything outside MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD; fail only when the license is missing.** (Recommended: the user's own choice stays theirs; the official bundle keeps rule 9.)
- B. Fail on anything outside that list.
- C. Show the license, never warn or fail.

Your answer:

## Q3. How sensitive may data be when it goes to a local model gateway or the chat channel? (P4-031)
Design: [P4-004](P4-004-sensitivity.md). S3 (secrets) never goes to any model; that is fixed. This is about S2 (file contents, uploads, chat text).
- **A. S2 may go to the local model gateway and to the user's own Claude Code session; the gate holds S2 for every other destination.** (Recommended: both stay on this PC, and the user chose them.)
- B. S2 is held for every model; only S0 and S1 go.
- C. Ask once per destination, then remember the answer.

Your answer:

## Q4. What is the default autonomy before the user sets any rule? (P4-036)
Design: [P4-005](P4-005-autonomy.md). Security settings, autonomy changes and publishing are at least "ask" whatever the answer.
- **A. `read` allowed; `edit-project-files` allowed in projects the user marked as trusted; everything else asks.** (Recommended: matches how people use Claude Code today.)
- B. Everything but `read` asks.
- C. Follow the agent tool's own permission mode and only add the floors.

Your answer:

## Q5. Should ZenArch set any budget by default? (P4-042)
Design: [P4-006](P4-006-budgets-secret-check.md). A "stop" budget denies the session's next permission request; it never kills a process.
- **A. No budget by default; a warn-only line at 80 % of the 5-hour limit when the status line reports it.** (Recommended: no surprise stops.)
- B. No budget at all until the user sets one.
- C. A default stop budget (for example 500 tool calls per session).

Your answer:

## Q6. Who does the outside security review, and when? (P4-059)
Design: [P4-009](P4-009-security-review.md). The run does the threat model and an internal pass first.
- **A. After the internal pass, the board asks one outside reviewer (a volunteer or a paid audit) to review the core and the server.** (Recommended.)
- B. A public call for review with a bounty-free disclosure policy (SECURITY.md).
- C. Only the internal pass for 0.4.0; the outside review before 1.0.

Your answer:
