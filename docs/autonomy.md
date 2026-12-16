# Autonomy per agent, project and kind of action

Autonomy says, for one agent, one project and one kind of action, whether a request runs, asks you, or is refused. There is no global switch. Design: [docs/design/P4-005-autonomy.md](design/P4-005-autonomy.md).

> State (16/12/2026): the rules, their storage and the `/api/autonomy` route are built, and the policy engine reads them for each request. The policy hooks name the session as the rule's `agent` (`session:<session id>`, the register id), and the project is the last name of the session's folder. A rule can only make the engine stricter than its floors: the fixed deny list, the halt, the personal deny list and L3 ask in normal mode hold whatever a rule says (`test/policy-autonomy.test.ts`). There is no settings screen yet.

## Kinds of action
`read`, `edit-project-files`, `run-shell`, `fetch-web`, `call-mcp-tool`, `git-push`, `publish`, `send-message`, `spend`, `change-security-settings`, `change-autonomy`. Only a change to the core adds a kind.

## A rule
```json
{ "agent": "builder", "project": "site", "kind": "edit-project-files", "decision": "allow" }
```
`agent` and `project` are optional; `decision` is `allow`, `ask` or `deny`.

## Which rule wins
1. The most specific rule that matches: agent and project, then agent only, then project only, then kind only.
2. Two rules equally specific: the strictest wins (`deny`, then `ask`, then `allow`).
3. No rule: the default table (board answer [Q4](design/BOARD_QUESTIONS_P45.md)). `read` is allowed; `edit-project-files` is allowed in a project the human marked as trusted; everything else asks. Only the human edits the trusted list (`trustedProjects` in the autonomy document); each change is audited as `autonomy.trusted`.
4. **Floors**: `change-security-settings`, `change-autonomy` and `publish` are never below `ask`, whatever a rule says. The deny list (level L4) is always `deny`.

The code is `src/core/autonomy.ts` (pure) and its tests are in `test/autonomy.test.ts`.

## The system never grants itself a permission
- The rules are in `<home>/control/autonomy.json`, part of the control state: an index rebuild never touches them.
- Only the human may change them. `saveAutonomy()` refuses a change whose source is an agent, an automation or a device, writes nothing, and records `autonomy.refused` in the audit log (`test/autonomy-store.test.ts`).
- The only way to save rules is `POST /api/autonomy` with `{ "rules": [...], "confirm": true }`, after the start token, same-origin and JSON checks of every write route. No plugin, agent or MCP tool reaches it (AGENTS.md rule 14).
- Every accepted change is audited as `autonomy.change`, with the rules before and after in plain words.

## Read them
`GET /api/autonomy` returns the rules, the kinds, the floors and the default decision.
