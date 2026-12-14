# Phase 2: Decision room

**State:** current phase. **Release:** 0.2.0. **Tasks:** [tasks/phase-2.md](../../tasks/phase-2.md). Levels and statuses: [README.md](README.md).

## Goal
Every decision an agent needs from you reaches one card in ZenArch, with its risk, its effect and its source. You answer there, or stop everything with one button. Nothing is decided behind your back, and a native prompt is never blocked: when ZenArch is down or slow, the agent tool falls back to its own prompt.

## Why it matters
Phase 1 lets you see. Phase 2 lets you decide from the same screen. Decisions, risk and an emergency stop are where other dashboards are thinnest, and they are the base of phase 3 (orders) and phase 4 (autonomy per agent).

## In this phase
- Permission requests of interactive agent sessions (Claude Code first), answered from a card.
- A risk level (L0-L4) per action, a policy engine with a fixed deny list, two modes (`normal`, `godmode`).
- The Needs-you tab, the emergency stop, the lead session woken with a brief, a simple Daily Review, the attention manager.

## Not in this phase
- Giving orders and delegating tasks (phase 3).
- Autonomy per agent, project and kind of action, plugin isolation (phase 4).
- Decisions from the phone (phase 6).

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M2-2.1 | Cockpit chat | Chat with a live Claude Code session from the cockpit, and with a local model gateway | Built and documented ([#115](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/115), [docs/chat.md](../chat.md)) | ✅ done | - |
| M2-A | Decision hook | A permission request shows as a card; Allow or Deny there answers the agent | A fake request goes from hook to card to answer in a test, and a live session is not delayed | 🔨 doing | P2-001 to P2-012 |
| M2-B | Risk per action | Each request carries a level L0 to L4, its effect and its source | Common tools are classified by a tested table; the card shows the level by shape and word | 🟢 ready | P2-020 to P2-024 |
| M2-C | Policy engine and modes | Deny-list cases refused at once; `normal` and `godmode` decide what needs you | Every deny-list case is refused in both modes (test); every decision is in the audit with its rule | 🙋 board | P2-030 to P2-039 |
| M2-D | Needs-you tab | One list of everything waiting for you, oldest first, usable by keyboard and phone | The share of requests answered from Needs-you is measured by a script from the audit | 🟢 ready | P2-040 to P2-045 |
| M2-E | Emergency stop | One button (and one command) denies every pending and new request until you resume | The stop takes effect in under one second (test); agent tools are never killed | 🙋 board | P2-050 to P2-054 |
| M2-F | Lead session and hand-over | The lead session is woken with a ready brief, and replaced by a fresh one with a hand-over brief when its context grows | The replacement rule and the brief are written and tested | 🙋 board | P2-060 to P2-065 |
| M2-G | Situation report | Pending decisions, their age and risk, in the report and through MCP | The report and the MCP tool list them in tests | 🟢 ready | P2-070 to P2-072 |
| M2-H | Daily Review | A short daily summary of decisions, sessions and quota, also saved as Markdown | The view and the file are built from the journal and the audit | 🙋 board | P2-080 to P2-083 |
| M2-I | Attention manager | Five attention levels, quiet hours and "why now?" on every alert | Quiet hours hold back low alerts (test) | 🙋 board | P2-090 to P2-094 |
| M2-J | Phase exit and 0.2.0 | One real week through Needs-you, then the 0.2.0 release | The exit conditions below all pass | 🙋 board | P2-100 to P2-101 |

## Exit conditions
From [ROADMAP.md](../../ROADMAP.md), phase 2.

| Condition | How it is measured | Milestone |
|---|---|---|
| 100% of permission requests in watched sessions go through Needs-you for a week | Script over the audit (P2-045), during P2-100 | M2-D, M2-J |
| Every deny-list case refused in both modes | Test P2-035 | M2-C |
| Emergency stop under one second | Test P2-054 | M2-E |
| A written and tested rule for replacing a lead session, the core writes the hand-over brief | Test P2-065 | M2-F |

## Decisions waiting for the maintainers
They block most of the phase; each one is a short proposal in its task's issue, then a choice.
- P2-020 the L0-L4 levels · P2-031 the fixed deny list · P2-033 what each mode allows
- P2-040 the Needs-you layout · P2-050 what the stop does and never does
- P2-060 when to wake the lead and the brief format · P2-063 the replacement rule
- P2-080 what the Daily Review shows · P2-090 the attention levels and quiet hours
- P2-010 a live check in a real session (needs a person at the PC)

## Order
A (hook) comes first and feeds everything. B and C (risk, policy) come next; the hook then asks the policy engine (P2-036). D (Needs-you) and E (stop) build on A and C. F, G, H and I can move in parallel once their decisions are made. J closes the phase.
