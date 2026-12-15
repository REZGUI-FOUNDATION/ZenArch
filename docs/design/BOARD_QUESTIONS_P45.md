# Board questions: phases 4 and 5

Questions the phase 4 and 5 cloud run cannot answer alone: defaults that change user behaviour, permission policy, anything that could send data off the PC. Each has lettered options and a recommendation. Write your letter (or your own answer) on the `Your answer:` line; the rows marked `board` in [tasks/phase-4.md](../../tasks/phase-4.md) and [tasks/phase-5.md](../../tasks/phase-5.md) wait for it. The run goes on with everything that does not depend on an answer.

## Q1. Which plugins run in their own process by default? (P4-015)
Design: [P4-001](P4-001-plugin-isolation.md). Each isolated plugin costs one Node process.
- **A. Only plugins from outside the ZenArch package (third-party).** Bundled plugins stay in the core's process. (Recommended: same safety where the risk is, no extra memory for the bundle.)
- B. Every plugin, bundled ones too. Safest, costs one process per plugin on a weak laptop.
- C. None by default; the user opts in per plugin.

Your answer: **A. Only third-party plugins.** (board 15/12/2026)

## Q2. Which licenses may a third-party plugin have? (P4-019)
Design: [P4-002](P4-002-plugin-check.md). The check reads the SPDX id in the plugin's `package.json`.
- **A. Warn on anything outside MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD; fail only when the license is missing.** (Recommended: the user's own choice stays theirs; the official bundle keeps rule 9.)
- B. Fail on anything outside that list.
- C. Show the license, never warn or fail.

Your answer: **A. Warn outside the list; fail only when the license is missing.** (board 15/12/2026)

## Q3. How sensitive may data be when it goes to a local model gateway or the chat channel? (P4-031)
Design: [P4-004](P4-004-sensitivity.md). S3 (secrets) never goes to any model; that is fixed. This is about S2 (file contents, uploads, chat text).
- **A. S2 may go to the local model gateway and to the user's own Claude Code session; the gate holds S2 for every other destination.** (Recommended: both stay on this PC, and the user chose them.)
- B. S2 is held for every model; only S0 and S1 go.
- C. Ask once per destination, then remember the answer.

Your answer: **A. S2 may go to the local model gateway and to the user's own Claude Code session only.** (board 15/12/2026)

## Q4. What is the default autonomy before the user sets any rule? (P4-036)
Design: [P4-005](P4-005-autonomy.md). Security settings, autonomy changes and publishing are at least "ask" whatever the answer.
- **A. `read` allowed; `edit-project-files` allowed in projects the user marked as trusted; everything else asks.** (Recommended: matches how people use Claude Code today.)
- B. Everything but `read` asks.
- C. Follow the agent tool's own permission mode and only add the floors.

Your answer: **A. This is the default for the normal mode; the board's earlier godmode decisions do not change.** (board 15/12/2026)

## Q5. Should ZenArch set any budget by default? (P4-042)
Design: [P4-006](P4-006-budgets-secret-check.md). A "stop" budget denies the session's next permission request; it never kills a process.
- **A. No budget by default; a warn-only line at 80 % of the 5-hour limit when the status line reports it.** (Recommended: no surprise stops.)
- B. No budget at all until the user sets one.
- C. A default stop budget (for example 500 tool calls per session).

Your answer: **A. No budget; a warn-only line at 80 % of the 5-hour limit.** (board 15/12/2026)

## Q6. Who does the outside security review, and when? (P4-059)
Design: [P4-009](P4-009-security-review.md). The run does the threat model and an internal pass first.
- **A. After the internal pass, the board asks one outside reviewer (a volunteer or a paid audit) to review the core and the server.** (Recommended.)
- B. A public call for review with a bounty-free disclosure policy (SECURITY.md).
- C. Only the internal pass for 0.4.0; the outside review before 1.0.

Your answer: **C. The internal pass is enough for 0.4.0; the outside review comes before 1.0.** (board 15/12/2026)

## Q7. Must the human confirm each tool that connects through `/connect`? (P5-012)
Design: [P5-003](P5-003-bridges-connect.md). A connected tool can only report its state, never act.
- **A. Yes: a six-digit code and the tool's name show on screen; the tool gets its token only after the human confirms.** (Recommended: any program on the PC can reach loopback; the confirm keeps fake agents off the board.)
- B. Any loopback program may connect; the screen lists it and the human can revoke it.
- C. Only tools named in a list the human edits beforehand.

Your answer: **A. Yes, with a six-digit code confirmed on screen.** (board 15/12/2026)

## Q8. May the REST bridge poll a host that is not on this PC? (P5-015)
Design: [P5-003](P5-003-bridges-connect.md). Polling a remote URL is a network call from ZenArch to a third party (rule 5).
- **A. No: loopback only.** A remote tool reports through its own bridge on this PC. (Recommended: no new path off the PC.)
- B. Yes, per host, after the human adds the host and confirms a warning; every poll is audited.

Your answer: **A. Loopback only (built this way in P5-015).** (board 15/12/2026)

## Q9. May ZenArch estimate costs from a price table? (P5-020)
Design: [P5-004](P5-004-cost-per-agent.md). Today the plan shows only costs a tool reports itself, else "not recorded".
- **A. No price table.** Only reported values, quota share and "not recorded" with the reason. (Recommended: no guessed numbers, rule 1.)
- B. A price table in the repository, updated by hand, each estimate labelled "estimate" with the table's date.

Your answer: **A. No price table.** (board 15/12/2026)

## Q10. May ZenArch store a shared secret to read an OpenClaw gateway? (P5-024)
Design: [P5-001](P5-001-second-orchestrator.md). The first version reads only gateways that need no secret on loopback.
- **A. Yes, like the local model key: owner-only file in the ZenArch home, never logged, never sent to the browser, loopback only.** (Recommended: the same rule the board set on 13/12/2026 for local gateways.)
- B. No: support only gateways with no auth on loopback.
- C. Read the secret from OpenClaw's own config file at each connect, never copy it.

Your answer: **A. Yes, in an owner-only file, like the local model key.** (board 15/12/2026)

## Q11. May ZenArch start agents through ACP? (P5-029)
Design: [P5-002](P5-002-acp-adapter.md). With ACP, ZenArch starts the agent and holds the chat. Claude is never run through ACP (its ACP route uses the Agent SDK, refused by rule 4).
- **A. Yes, for agents that ship an ACP mode themselves (for example `gemini --acp`, `opencode acp`), from a list the human edits; each launch audited; permission requests become decision cards and no answer means reject.** (Recommended: covers milestone M5-B without keys in ZenArch.)
- B. No ACP launch; only read sessions other tools started (not possible with ACP today [TO VERIFY]).
- C. Yes, for any ACP command the human types, adapters included.

Your answer: **A. Yes, for agents that ship an ACP mode, from a list the human edits. Claude is never run through ACP.** (board 15/12/2026)

## Q12. How does the human confirm an install recipe? (P5-035)
Design: [P5-005](P5-005-install.md). Every step's exact command is shown first; every step is audited; a failed step rolls back.
- **A. Confirm each step that changes the PC (install, configure); `check` and `test` steps run without asking.** (Recommended: the human sees and approves every change.)
- B. Confirm the whole recipe once, after seeing every command.
- C. Confirm each step, checks and tests included.

Your answer: **A. Confirm each step that changes the PC; `check` and `test` steps run without asking.** (board 15/12/2026)

## Q13. May ZenArch keep a device key to read an OpenClaw gateway? (P5-022, P5-023, P5-025)
Design: [P5-001](P5-001-second-orchestrator.md), "Checked on a real gateway". OpenClaw 2026.12.12 refuses any client without a signed Ed25519 device identity, even with auth `none` on loopback. On loopback it pairs the device without a prompt and returns a device token.
- **A. Yes: ZenArch makes one Ed25519 key, keeps it in an owner-only file in the ZenArch home, never logs it or sends it to the browser, connects only to loopback, asks only `operator.read`, and does not keep the device token (it signs each connect instead).** (Recommended: the smallest credential that works; the key opens nothing but this local gateway.)
- B. Yes, as A, and also keep the device token to reconnect without signing.
- C. No: drop the OpenClaw adapter and pick another orchestrator for milestone M5-A.

Your answer: **A. Yes: one key in an owner-only file, loopback only, read only, and the device token is not kept.** (board 15/12/2026)
