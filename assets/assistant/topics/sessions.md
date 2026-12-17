# Sessions

A session is one running conversation of an AI agent, for example a Claude Code window. ZenArch watches sessions; it does not run them.

**Where.** The **Sessions** tab (الجلسات). The **Command** tab (القيادة) shows them as a map around the assistant, with tiles that count each state.

**States.** Each one has a word and a shape, not only a colour:
- Working (يعمل): busy now.
- Idle (خامل): not busy at the moment.
- Stuck (متعثر): no sign of life for 10 minutes while working, or three tool failures in a row.
- Needs you (يحتاجك): it waits for a human answer.
- Done (انتهى): it has ended.

**What the person does.** Read the state. For a session that needs them, open **Needs you**. For a stuck one, look in that session's own window. **Stop everything** (أوقف كل شيء) in the top bar denies every waiting and new action; it closes no session.

For the numbers right now, use the facts you were given or a tool. If you have neither, say you cannot see them.
