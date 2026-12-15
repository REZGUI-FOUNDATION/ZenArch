# P4-005: autonomy per agent, project and kind of action

Task [P4-005](../../tasks/phase-4.md), milestone M4-E. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
The roadmap asks for autonomy set per agent, per project and per kind of action, never one global switch, and a system that never grants itself a permission. The policy engine (P2-030 to P2-034, still in design) will give each request a risk level L0 to L4 (docs/ENTITY-MODEL.md, section 4). Autonomy says, for a given agent, project and kind of action, whether a request at that level runs, asks the human, or is refused.

## Options
| Option | Verdict |
|---|---|
| A. One global mode (ask, auto) | Refused by the roadmap. |
| B. A rule table: `(agent?, project?, kind) -> allow / ask / deny`, most specific rule wins | **Recommended** |
| C. Rules written in a policy language | Too heavy for a weak laptop and for a human to read. |

## Recommendation
1. **Kinds of action** (fixed list, extended only by a core change): `read`, `edit-project-files`, `run-shell`, `fetch-web`, `call-mcp-tool`, `git-push`, `publish`, `send-message`, `spend`, `change-security-settings`, `change-autonomy`.
2. **Rule**: `{ agent?: string, project?: string, kind, decision: "allow" | "ask" | "deny" }`. Resolution: agent and project match > agent only > project only > kind only > default. On a tie, the strictest decision wins (deny > ask > allow).
3. **Floors that no rule lowers**: `change-security-settings`, `change-autonomy` and `publish` are at least `ask`; L4 (the deny list) is always `deny`.
4. **No self-granting**: a change to the rule table is an action of kind `change-autonomy`. It is accepted only from the human source (a write route that passed the token, Origin and confirmation checks of `src/server/write.ts`). A request whose source is an agent, a model, an automation or a device is refused and audited (milestone test).
5. The rules live in the control state (`<home>/control/autonomy.json`), not in the rebuildable index; every change is audited with the old and new rule.
6. The default table is a board question (Q4). Until it is answered, the safe default for any kind is `ask`.

## Entity changes
- Control state file `autonomy.json` with a version field.
- Audit actions `autonomy.change`, `autonomy.refused`.

## Security under the policy engine and rule 14
Autonomy is an input of the policy engine, never a plugin. The engine reads the rule for the request and keeps the stricter of the rule and the request's own level. Wiring into the engine waits for P2-032.

## Tests
- Resolve: most specific rule wins; ties go to the strictest; floors hold even with an `allow` rule.
- Change: a change from the human source is saved and audited; the same change from an agent source is refused and nothing is written (milestone test).

## Split
Rows P4-033 to P4-038 in [tasks/phase-4.md](../../tasks/phase-4.md).
