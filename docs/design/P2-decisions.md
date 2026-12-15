# Phase 2: six board decisions

The board approved these on 15/12/2026. They settle P2-040, P2-050, P2-060, P2-063, P2-080 and P2-090, and the tasks in [tasks/phase-2.md](../../tasks/phase-2.md) build them. The policy engine has its own note: [P2-030-policy-engine.md](P2-030-policy-engine.md).

## 1. Needs-you tab (P2-040)
- **Desktop:** a list and a detail pane. The list shows the title, the risk mark and the wait, oldest first. The pane shows the risk, the effect, the source, and Allow and Deny.
- **Phone:** one card at a time with its position ("2 of 5"), Allow, Deny and Next.
- Decisions and waiting sessions are one list. Every action works from the keyboard. Right-to-left languages mirror the two panes.

## 2. Emergency stop (P2-050)
- The stop denies every pending request and every new action until Resume, in both modes. The deny reason says that the human stopped everything.
- It never closes a session and never kills an agent tool (AGENTS.md rule 9 and the roadmap). A command that already started goes on; the screen lists what still runs.
- A session started in godmode is treated as stopped too. After Resume, godmode stays off until the human turns it on again: the policy engine applies the `normal` rules to that session.
- It holds only for sessions that run the policy hook (P2-110). The state is one file in the control state, so the hook sees it with no server.
- Only the human source may stop or resume from the cockpit. Commands: `zenarch halt` and `zenarch resume`. An agent may call `halt` (it only makes things safer); `resume` from an agent's shell is refused as far as the engine can tell (deny case D3).
- Exit test: the next action is denied in under one second (P2-054).

## 3. Waking the lead session (P2-060)
- **When:** an event that needs judgement (an escalation, a lead that broke down, a report that is due), the human's request, or a time the human set.
- **Limits:** at most one automatic wake every 30 minutes, except for a critical event. No automatic wake while the 5-hour limit is at 90 % or more. The human's own request has no limit.
- **How:** an interactive session only (AGENTS.md rule 4): a channel message to the live lead, or a new visible terminal. Each wake is audited with its reason.
- **Brief:** one page of Markdown built by the core with no model: what changed since the last wake, what waits for the human, what broke, the quota, and the question that caused the wake.

## 4. Replacing a lead session (P2-063)
- At 60 % of the context window (from the status line sensor) the lead finishes its current step, the core writes the hand-over brief, and a new session starts with it. No question to the human.
- Never while the lead waits for the human's answer. The old session is kept, not deleted.
- 60 % is an estimate, not a measurement; it is a setting. When the percentage is not reported, nothing is replaced.
- The hand-over brief is the wake brief plus: the goal, the decisions taken, the open steps and the files in use.

## 5. Daily Review (P2-080)
- Five short sections: what waits for you, what was done, what did not go well, your decisions yesterday, the quota.
- It shows at the first opening of the day and is saved as a Markdown file in the data home. It is built from the journal and the audit log with no model. An empty section says so.
- Recurring reminders and suggested improvements come later.

## 6. Attention levels and quiet hours (P2-090)
| Level | Examples | What happens |
|---|---|---|
| Critical | a refused deny-list action, a secret written to a file | sound and notification, at any time |
| Needs a decision | a permission request, a question from an agent | notification, and a card in Needs you |
| Important | a stuck session, a quota window at 90 % | silent notification |
| Information | a task finished | Activity only |
| Background | a backup finished | log only |

- **Quiet hours:** only Critical passes. The rest is gathered in one digest afterwards. The hours are the human's and are off until set.
- Sounds and browser notifications stay opt-in, as in [docs/ui.md](../ui.md).
- Every alert says "why now?" in one line. No model may lower a security alert.
