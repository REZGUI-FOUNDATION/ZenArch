# Decisions: permission requests

When an agent wants to do something that needs a yes, ZenArch can show it as a card, not only in the agent's own window.

**Where.** The **Needs you** tab (يحتاجك), and the same cards on the Command tab. A card shows the tool, a risk level from L0 (only reads) to L4 (never allowed), one short line of what it wants, the project, and the seconds left.

**What the person does.** Press **Allow** (اسمح) or **Deny** (ارفض), with an optional note to the agent. **Always allow here** (اسمح دائمًا هنا) remembers that exact command in that project; it is offered only for lower risk levels.

**Good to know.**
- If nobody answers in time, the agent's own prompt stays and can still be answered there. The first answer wins.
- Some actions are refused at once, with no card.
- You never answer a card. Show it and let the person choose.
- Cards come from Claude Code sessions, so Claude Code must be connected first.
