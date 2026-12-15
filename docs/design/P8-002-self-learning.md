# P8-002: self-learning by rules, proposed and never applied alone

Task [P8-002](../../tasks/phase-8.md), milestone M8-A. Status: design, written 15/12/2026 by the phase 8 cloud run. Board question: [Q12](BOARD_QUESTIONS_P6_P10.md).

## Problem
The roadmap promises that ZenArch "learns". ZenArch ships no model (intent list), and the phase 4 exit condition says the system never grants itself a permission. So learning can only be plain rules over what is already recorded, turned into proposals the human accepts.

## Answer (Q12)
Recommended A, taken by the board's standing answer: proposals only. Nothing changes until the human accepts, and every accepted change has one-click undo.

## How it works
1. **Rules, not a model.** `proposals(input) -> Proposal[]` is pure. Input: the audit entries and journal records of a window (14 days by default), the current autonomy rules, the dismissed proposals. No clock, file or network inside.
2. **First rules** (each one a named function, each with its test):

| ID | When | Proposes |
|---|---|---|
| R1 | The human allowed the same kind of action, in the same project, at least 5 times in the window, and never refused it | An autonomy rule `allow` for that kind and project |
| R2 | The human refused the same kind, for the same project, at least 3 times | An autonomy rule `deny` for that kind and project |
| R3 | The human created the same task title at the same weekday and hour 3 weeks in a row | A recurring task template (P3, `recurring.ts`) |

2b. **Data the rules read** (P8-007): `policy.ask` audit entries give the kind and level of a request; `decision.answer` entries give the human's answer; the two join by session and tool. The audit does not name the agent, so rules never scope by agent. The project is the session folder's name, as the policy hook names it, read from the session rows of the journal. An answer whose kind or project is unknown teaches nothing.
3. **Never proposed:** a rule for a kind with a floor (`change-security-settings`, `change-autonomy`, `publish`) that would go below it; anything at level L3 or L4; anything that touches the deny lists; godmode. The check lives in the pure function and has its own test.
4. **A proposal** holds: a stable id (sha256 of rule ID and subject, so a dismissed proposal stays dismissed), one plain sentence, the exact change (P8-011 turns it into an action envelope, P3-040), and its evidence (audit seqs or journal ids the human can open).
5. **Shown as a card** in Needs you at the level "Information" (P2-090): it never makes a sound and never interrupts.
6. **Accept** sends the envelope through `requestAction` with source `human`; the policy engine still decides (an autonomy change asks, by its floor). **Dismiss** is a record in the control log `proposals`; the same id is not shown again.
7. **Undo:** the accept record keeps the inverse envelope (remove the rule, delete the template). One click sends it through `requestAction` again, as a new audited action. The receipt's undo line (`undo.ts`) only shows it; it never runs anything.
8. **When:** computed on demand when Needs you is read, at most once a minute; no timer of its own.

## Limits
- Thresholds (5, 3, 3 weeks, 14 days) are first values in a constant table, named in the card's "why".
- At most 3 open proposals at a time, oldest first, so the list never floods.

## Files
| File | Role | Row |
|---|---|---|
| `src/core/proposals.ts` | rules R1 to R3 and the never-list (pure) | P8-007 |
| `src/core/proposals-store.ts` | the control log `proposals` (accept, dismiss) and its fold | P8-007 |
| `src/server/proposals-route.ts`, `ui/src/components/Proposals.tsx` | the card; accept, dismiss and undo through `requestAction` | new row P8-011 |

## Tests
- Each rule fires on its fixture and not one event below its threshold.
- The never-list: a fixture that would propose a floor kind, an L3 action or a deny-list change proposes nothing.
- A dismissed id is not proposed again; accept goes through `requestAction` (a refusal leaves no rule).

## Split
P8-007 holds the core (two files, under 200 lines) and needs no action path. The route and the card are a new row, P8-011, needing P8-007 and P3-040 (`requestAction`, another run).
