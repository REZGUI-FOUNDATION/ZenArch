# Autonomy per agent, project and kind of action

Autonomy says, for one agent, one project and one kind of action, whether a request runs, asks you, or is refused. There is no global switch. Design: [docs/design/P4-005-autonomy.md](design/P4-005-autonomy.md).

> State (16/12/2026): the rules, their storage and the `/api/autonomy` route are built, and the policy engine reads them for each request. The policy hooks name the session as the rule's `agent` (`session:<session id>`, the register id), and the project is the last name of the session's folder. A rule can only make the engine stricter than its floors: the fixed deny list, the halt, the personal deny list and L3 ask in normal mode hold whatever a rule says (`test/policy-autonomy.test.ts`). The trusted folders have a card in Settings; the rules have no screen yet.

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
3. No rule: the default table (board answer [Q4](design/BOARD_QUESTIONS_P45.md)). `read` is allowed; `edit-project-files` is allowed in a project the human marked as trusted; everything else asks. Only the human edits the trusted list; each change is audited as `autonomy.trusted`. See [Trusted folders](#trusted-folders).
4. **Floors**: `change-security-settings`, `change-autonomy` and `publish` are never below `ask`, whatever a rule says. The deny list (level L4) is always `deny`.

The code is `src/core/autonomy.ts` (pure) and its tests are in `test/autonomy.test.ts`.

## Trusted folders
`trustedProjects` in the autonomy document lists what you trust. For a real agent session, only a **full folder path** counts. The session's folder must be that folder or inside it; on Windows the letter case and the kind of slash do not matter. A plain name never counts for a session, because any other copy with the same folder name would be trusted too. (An action inside ZenArch on a task still compares the task's project name; no such action edits files today.)

**State:** trust is applied by the decision hook, which `zenarch setup` and the Connect button install ([decisions.md](decisions.md)). On a PC where that hook is not installed, the agent tool asks as before.

**What trust allows:** the agent changes files inside the folder it works in without asking. That includes scripts and build files that you or a tool may run later, so trust a folder only when you would accept such edits in it.

**What still asks inside a trusted folder:** an edit to a file that another program runs or loads by itself later. The list is in one place, `src/sensors/runs-later.mjs`, with the reason for each name: `.git`, `.husky`, `.claude`, `.gemini`, `.codex`, `.cursor`, `.vscode`, `.idea`, `.mcp.json` and `.envrc`, at any depth and in any letter case. A Windows short name (`GIT~1`) asks too. A folder that itself lies under one of these names, such as a worktree in `.claude/worktrees/`, asks for every edit. An autonomy rule you wrote for `edit-project-files` still decides by itself. A link with another name is not seen.

**What else still asks or is refused:** commands, the web, MCP tools, edits outside the session's folder, the permission and hook settings of the agent tool (L3), and any change in plan mode. The fixed deny list, the stop, your personal deny list and a rule that says `deny` or `ask` all win over trust (`test/trusted-folders.test.ts`).

**What can never be trusted:** a whole drive, your home folder or a folder that holds it, the ZenArch home, the agent tool's `~/.claude`, a relative path and a network path. The hooks check this again, so an unsafe entry written by hand does nothing. A damaged document trusts nothing.

Settings > Trusted folders shows the list, adds a folder after a confirm and removes one. `GET /api/autonomy/trusted` returns the list and the folders ZenArch already knows. `POST` takes `{ "op": "add" | "remove", "folder": "...", "confirm": true }` with the same checks as the rules, on the PC only, never from a paired phone.

## The system never grants itself a permission
- The rules are in `<home>/control/autonomy.json`, part of the control state: an index rebuild never touches them.
- Only the human may change them. `saveAutonomy()` refuses a change whose source is an agent, an automation or a device, writes nothing, and records `autonomy.refused` in the audit log (`test/autonomy-store.test.ts`).
- The only way to save rules is `POST /api/autonomy` with `{ "rules": [...], "confirm": true }`, after the start token, same-origin and JSON checks of every write route. No plugin, agent or MCP tool reaches it (AGENTS.md rule 14).
- Every accepted change is audited as `autonomy.change`, with the rules before and after in plain words.

## Read them
`GET /api/autonomy` returns the rules, the kinds, the floors and the default decision.
