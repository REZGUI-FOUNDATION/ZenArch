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
