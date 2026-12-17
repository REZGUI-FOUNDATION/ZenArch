# The Agents tab (الوكلاء)

Each agent company with its agents, as the orchestrator last reported them, then the bots. An agent company is a tool that runs a team of agents (Paperclip is an example).
Also asked: what are agents, where are the bots, وين الوكلاء، ايش الفرق بين الوكيل والجلسة.

## The table
For each company: status, agent, role, its own status, open issues, live runs, queue, last heartbeat and error. If the company stops answering it shows how long ago, with **Retry**. The tool zenarch_agents reads the same register.

## Leads
A session can be marked **Lead** (قائد): then a task can be handed to it, it can be woken with a brief, and it can get a fault of ZenArch to look at. It gets no new permission. Press **Make lead** in the session's row; **Remove lead** (اسحب القيادة) takes it back. **Leads at once** (القادة في وقت واحد) in Settings sets how many may work together, from 1 up; the rest wait in a queue.

## Bots
**Bots** (الروبوتات): a bot profile says which channel a bot uses, what it may do and the highest risk level it may reach. **Add a bot** (أضف روبوتًا), **Change**, **Remove**. ZenArch refuses anything outside the limits when the bot asks ZenArch to act. What a bot does elsewhere is not stopped.
