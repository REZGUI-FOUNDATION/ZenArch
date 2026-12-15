# The lead session: wake brief and hand-over

The lead is the interactive agent session the human marked as lead (see [agent-register.md](agent-register.md)). ZenArch never runs it in a non-interactive mode (AGENTS.md rule 4). The board's rules are in [design/P2-decisions.md](design/P2-decisions.md), sections 3 and 4.

## Waking the lead
- **When:** the human asks (`POST /api/lead/wake`, no limit), or an event that needs judgement, or a time the human set.
- **Limits** (`src/core/wake.ts`): at most one automatic wake every 30 minutes, except a critical event; no automatic wake while the 5-hour limit is at 90 % or more.
- **How:** a live marked lead gets the brief as a channel message. With none, a new visible terminal opens in a saved folder, with a pointer to the brief as its first message (`claude "query"`).
- **Audit:** `lead.wake` and `lead.wake-refused`, with the reason.

## The wake brief
One page of Markdown built with no model (`src/core/wake-brief.ts`): the question that caused the wake (quoted), what changed since the last wake, what waits for the human, what broke, and the quota. An empty section says so. It is saved owner-only in `<home>/briefs/`.

## Replacing the lead
- `shouldReplace()` (`src/core/hand-over.ts`): at 60 % of the context window, from the status line sensor. 60 % is an estimate and a setting. Never while the lead waits for the human; never when the percentage is not reported.
- The hand-over brief is the wake brief plus the goal of the tasks the old lead holds, the decisions taken, the open steps and the files it has locked. The old session is kept.

## Not built yet
- Automatic wakes from events and times call the same core; the callers come with the attention manager.
- Starting the new session at 60 % on its own, and a live check on a real PC [TO VERIFY].
