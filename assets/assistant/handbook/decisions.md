# Decisions: permission requests (القرارات)

When an agent wants to do something that needs a yes, ZenArch shows it as a card, not only in the agent's own window. See also the needs-you page.

## Where are the requests
Also asked: where do i approve, an agent is asking me, where are the permission requests, وين أوافق، وين الطلبات.
The **Needs you** tab (يحتاجك), and the same cards on the Command tab. A card shows the tool, a risk level from L0 (only reads) to L4 (never allowed), one short line of what it wants, the project, and the seconds left.

## What the person does
Press **Allow** (اسمح) or **Deny** (ارفض), with an optional note to the agent. **Always allow here** (اسمح دائمًا هنا) remembers that exact command in that project; it is offered only for lower risk levels. The list of remembered ones is in Settings, Policy.

## Good to know
- If nobody answers in time, the agent's own prompt stays and can still be answered there. The first answer wins.
- Some actions are refused at once, with no card.
- The assistant never answers a card. It shows the card and lets the person choose. The tool zenarch_pending_decisions lists them.
- Cards come from Claude Code sessions, so Claude Code must be connected first.
- Budgets can also add a line under Needs you (Settings, **Budgets**, الميزانيات): Warn adds a line, Stop makes ZenArch refuse that session's next request.
