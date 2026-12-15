# P7-002: teams with a lead

Task [P7-002](../../tasks/phase-7.md), milestone M7-A. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
With several levels (P7-001), a lead needs to know whom it may hand work to, and the human needs to say it once instead of per task. A team is a named group of agents from the register (P3-023) with one lead.

## Options
| Option | Verdict |
|---|---|
| A. Teams in a control document, written by the human only; a team lead delegates only to its members | **Recommended** |
| B. Leads form their own teams | Refused: an agent would widen its own reach. |
| C. No teams; every "may lead" agent may take work from any lead | Kept as the rule for a lead with no team. |

## Recommendation
1. **Record.** Control document `teams.json`: `{ v: 1, teams: { <team id>: { name, lead, members, created } } }`. `id` is `team-` and 8 hex digits; `name` is 1 to 60 characters on one line; `lead` and each member are register ids (`session:<id>` or `agent:<company>/<agent>`, the form of `leads.ts`).
2. **One lead per team.** The lead is also a member. An agent may be a member of several teams and lead several.
3. **Human source only.** Create, rename, add and remove members, change the lead, delete: each is a whole-document write with a temp file and a rename, by the human source; an agent or automation source is refused. Each change is audited as `team.change` with the team id and what changed, never a goal or report.
4. **Members come from the register, but are kept by id.** A member whose session has ended stays in the team and is shown "gone" (heartbeat, P3-024); it cannot take a new delegation until it is live again.
5. **Use in delegation** (P7-001, point 3): when the asking lead is the lead of one or more teams, the new lead must be a member of one of them; a lead with no team may delegate to any agent marked "may lead". The "may lead" mark stays required in both cases: a team never grants it.
6. **Display.** The Agents tab lists teams above the agents, with the lead first. Read-only routes come first; writes from Settings.

## Entity changes
- Control document `teams.json`.
- Audit action `team.change`.

## Files and contracts
| File | Change |
|---|---|
| `src/core/teams.ts` (new) | `readTeams(home)`, pure `checkTeams(doc)`, `changeTeam(home, source, change)`; `teamsLedBy(teams, id)` |
| `src/server/teams-route.ts` (new) | `GET /api/teams`; `POST /api/teams` for the human, through `write.ts` checks |
| `ui/` Agents tab | team list, read only first |

## Limits
- At most 100 teams and 50 members per team; past them the change is refused.
- A broken or missing document means no team: delegation falls back to "may lead" marks only, never to wider rights.

## Tests
- An agent-source change is refused and writes nothing.
- A lead that is not a member is refused; a duplicate member is kept once.
- A broken document reads as no team.
- Delegation check: a team lead cannot hand work to a non-member; a lead with no team can hand it to any marked agent.

## Board questions
None.

## Split
P7-005 (core), P7-012 (server routes), P7-013 (UI). The team check inside delegation is part of P7-004.
