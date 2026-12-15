# P7-040: Models tab and the orchestra lead

Task [P7-040](../../tasks/phase-7.md), milestone M7-C. Status: design, written 15/12/2026 by the phase 7 cloud run.

## Problem
The human cannot see in one place which models do the work: each session's model is in its row, each saved gateway (P1-095) in Settings. Phase 7 adds a Models tab and an orchestra lead: a lead that sends a kind of work to a target. ZenArch never leads and never chooses with a model: it only matches rules the human writes.

## Options
| Option | Verdict |
|---|---|
| A. Route to the user's interactive agent sessions and to the saved loopback gateways only, by rules the human writes | **Recommended** (board Q9, answer A) |
| B. Also remote gateways with the user's own key | Needs a new amendment to rule 4; stays a community plugin. |
| C. No routing: the tab only shows | Kept as the first step (P7-043). |

## Recommendation
1. **The model list** (P7-042) is pure, from what ZenArch already has:
   - each session's model as its tool reports it (the `model` of the session row, from the SessionStart hook or the status line sensor), with the session and its project name;
   - each saved gateway: its name, its loopback address, and the model picked for it; the gateway's full model list only when the human presses "Refresh", one GET of the gateway's models path on loopback, never on a timer;
   - "not recorded" with the reason when a source gives nothing (a session with no model in its hooks yet; a gateway that did not answer; a gateway whose key is missing).
   Never a key, never a full path. The tab is read only (P7-043).
2. **Routing rules** (P7-044): control document `routing.json`, `{ v: 1, rules: [{ id, kind, target }] }`, human source only, audited `routing.change`. `kind` is a short label the human puts on a task (a new optional task field `kind`, 1 to 40 characters); `target` is `session:<id>` (a register session marked "may lead") or `gateway:<id>` (a saved gateway). The first rule whose `kind` matches wins; no rule means no routing.
3. **The orchestra lead** is a lead session the human marks for it in `routing.json` (`orchestra: <register id>`). It may:
   - hand a task to the target of its kind's rule: a delegation (P7-004) with the rule's target as the proposed lead;
   - ask ZenArch for one chat completion from a gateway target with the MCP tool `zenarch_route` `{ kind, prompt }`: ZenArch finds the rule, passes the prompt through the send gate (destination `local-model`, ceiling S2, S3 never), sends it with the existing loopback client, and returns the answer to the lead. ZenArch adds no system prompt of its own.
   Each routed request is an action through the policy engine (kind `call-mcp-tool`, L2 until the autonomy rules allow it), audited with the rule id, never the prompt.
4. **What never changes.** ZenArch never writes an agent tool's settings, never sets `ANTHROPIC_BASE_URL`, never starts an agent in a non-interactive mode, and never sends to a non-loopback address (rule 4 and its amendment of 13/12/2026).

## Entity changes
- Control document `routing.json`; optional task field `kind`.
- MCP tool `zenarch_route` (channel mode, orchestra lead only).
- Audit actions `routing.change`, `route.request`.

## Files and contracts
| File | Change |
|---|---|
| `src/core/models.ts` (new) | pure `modelList(sessions, gateways, refreshed)` -> rows `{ source, name, model?, reason? }` |
| `src/server/models-route.ts` (new) | `GET /api/models`; `POST /api/models/refresh` (human, one gateway) |
| `ui/` Models tab | read only |
| `src/core/routing.ts` (new) | `routing.json` read and write (human only), pure `routeFor(rules, kind)` |

## Limits
- At most 100 rules; a refresh waits at most 5 seconds and reads at most 256 KiB.
- `zenarch_route`: prompt at most 32 KiB, one request at a time per lead.

## Tests
- Model list: a session with a model, one without ("not recorded"), a gateway without key; no key and no full path in the output.
- Routing: first match wins; an agent-source change is refused; a remote address is refused.
- `zenarch_route`: an S3 prompt is held and audited; a call from a session that is not the orchestra lead is refused.
- **Milestone M7-C** (P7-046): work routed by a rule and checked by an eval.

## Board questions
- **Q9**: answered A by the standing answer of 15/12/2026.

## Split
P7-042 (model list), P7-048 (models route), P7-043 (UI), P7-044 (routing rules), P7-049 (`zenarch_route`), P7-046 (test), P7-047 (docs).
