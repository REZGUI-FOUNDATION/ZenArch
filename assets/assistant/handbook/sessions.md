# The Sessions tab (الجلسات)

A session is one running conversation of an AI agent, for example a Claude Code window. ZenArch watches sessions; it does not run them.
Also asked: where are my sessions, what is a session, وين الجلسات، ايش هي الجلسة.

## Where
The **Sessions** tab (الجلسات). The **Command** tab (القيادة) shows them as a map around the assistant, with tiles that count each state. A table shows, for each session: status, project, session, model, prompts, tool calls, failed calls, files changed and the blocker.

## States
Each one has a word and a shape, not only a colour:
- Working (يعمل): busy now.
- Idle (خامل): not busy at the moment.
- Stuck (متعثر): no sign of life for 10 minutes while working, or three tool failures in a row.
- Needs you (يحتاجك): it waits for a human answer.
- Done (انتهى): it has ended.

## What the person does
Read the state. For a session that needs them, open **Needs you**. For a stuck one, look in that session's own window. **Stop everything** in the top bar denies every waiting and new action; it closes no session. A session can be marked as a lead (**Make lead**, اجعلها قائدًا); see the agents page.
No session shows? "No live session or agent yet. Start a Claude Code session and it appears here." Claude Code must be connected first (the connect page).
For the numbers right now, use the facts you were given or a tool (zenarch_situation_report). If you have neither, say you cannot see them.
